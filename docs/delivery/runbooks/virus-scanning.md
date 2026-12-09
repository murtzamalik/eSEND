# Virus scanning (ClamAV)

Every upload (plan imports, review contributions, photos and samples of work) is scanned before anything is
stored. eSEND talks to a ClamAV daemon (`clamd`) over its standard INSTREAM protocol, so the scanner can run on
the same machine, as a sidecar container, or as a shared service.

## How eSEND behaves

| Situation | Result |
|---|---|
| ClamAV says `OK` | File is accepted and stored. The attachment records `scanEngine = clamav`. |
| ClamAV finds a signature | Refused with `MALWARE`. Nothing is stored. ClamAV logs the signature name. |
| ClamAV is down, times out, or answers with an error | Refused with `SCANNER_UNAVAILABLE` (HTTP 503). Nothing is stored. It is not reported as a virus. |
| `NODE_ENV=production` and no scanner configured | Every upload is refused (`SCANNER_UNAVAILABLE`). |
| Development with no scanner | Only the EICAR test file is refused (built-in check). |

The file type is checked first (PDF, Word, PNG, JPEG only, from the file's bytes, not its name), then the scan.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `SCANNER` | empty | Set to `clamav` to scan with ClamAV. |
| `CLAMAV_HOST` | `127.0.0.1` | Host of `clamd`. |
| `CLAMAV_PORT` | `3310` | TCP port of `clamd`. |
| `CLAMAV_TIMEOUT_MS` | `30000` | How long to wait for an answer before refusing the file. |

Keep `clamd`'s `StreamMaxLength` above eSEND's 10 MB upload limit (25 MB is used below), or large files are refused
as `SCANNER_UNAVAILABLE`.

## Check that it works

With the settings above in the environment:

```
npm run scanner:check
```

It sends a clean file and the EICAR test file through the same code every upload uses, and exits non-zero
unless the clean file passes and ClamAV itself blocks EICAR. Run it after every deployment and after any change to
the scanner. The automated tests also run against a real daemon when `CLAMAV_TEST_HOST` is set:

```
CLAMAV_TEST_HOST=127.0.0.1 npx vitest run src/lib/scanner.test.ts
```

Note that ClamAV only recognises EICAR when the file *starts* with it (that is how the test file is defined), so a
PNG with the EICAR text appended is correctly treated as clean. To test the upload screens, use the EICAR file
itself on the plan import, or a zip containing it saved as `.docx` (ClamAV looks inside the zip).

## Running it on a Windows development machine

ClamAV publishes a portable Windows build. Download `clamav-<version>.win.x64.zip` from
https://github.com/Cisco-Talos/clamav/releases (verify the `.sig` with the Talos key, fingerprint
`5BAD CA26 65EF 59DC F8A2 3D8B 707F 0DB4 8083 6771`), unzip it, and in that folder create:

`freshclam.conf`
```
DatabaseDirectory "C:\path\to\clamav\database"
DatabaseMirror database.clamav.net
```

`clamd.conf`
```
DatabaseDirectory "C:\path\to\clamav\database"
LogFile "C:\path\to\clamav\clamd.log"
LogTime yes
TCPSocket 3310
TCPAddr 127.0.0.1
StreamMaxLength 25M
MaxFileSize 25M
MaxScanSize 100M
```

Then:
```
mkdir database
freshclam.exe --config-file=freshclam.conf      # downloads ~110 MB of signatures
clamd.exe --config-file=clamd.conf --foreground   # leave running; ready when it prints "Self checking every 600 seconds"
```

and start eSEND with `SCANNER=clamav` (for example in `app/.env`). Run `freshclam` again to update signatures.

## Running it with Docker

`docker-compose.clamav.yml` adds the official `clamav/clamav` image next to the all-in-one container and points
eSEND at it:

```
cd app
docker compose -f docker-compose.yml -f docker-compose.clamav.yml up -d --build
```

The production image does not include the scripts folder, so check it through the app: import the EICAR file as a
plan (it must be refused with `MALWARE`) and a real plan (it must be accepted). This Docker file has not been run
yet: it was written for the hosting step, and the scanner itself was proven with the Windows build below.

The ClamAV container downloads signatures on first start (a few minutes; it reports healthy when ready) and keeps
them up to date itself with `freshclam`, so no cron job is needed.

## Deploying once hosting is chosen (Q1, Q4)

The scanner needs about **1.5 to 2 GB of RAM** (the signature database is held in memory; 3 GB briefly during a
signature reload) and outbound HTTPS to `database.clamav.net` for updates. It must never be reachable from the
internet: only eSEND talks to it, on port 3310.

| Hosting | Recommended shape |
|---|---|
| Azure Container Apps / App Service (UK South) | Run `clamav/clamav` as a sidecar container in the same app; `CLAMAV_HOST=127.0.0.1`. Give the app at least 3 GB memory. |
| AWS ECS Fargate (eu-west-2) | Second container in the same task definition; `CLAMAV_HOST=127.0.0.1`. Task memory 4 GB. |
| A UK VM or managed Docker host | The `docker-compose.clamav.yml` shape above. |
| Several app instances | One small internal ClamAV service (2 replicas behind an internal load balancer) shared by all instances; `CLAMAV_HOST` is its internal name. |

Whatever the hosting, before go-live:

1. Set `SCANNER=clamav` and `CLAMAV_HOST` / `CLAMAV_PORT` in the production environment.
2. Run `npm run scanner:check` from a machine that can reach the scanner (for example a release job or a
   checkout on the same network), with the production `CLAMAV_HOST`; it must print `PASS`.
3. Upload one real plan and the EICAR file through the app; the first must succeed and the second must show
   `MALWARE`.
4. Add monitoring: alert if `scanner:check` fails, or if uploads return `SCANNER_UNAVAILABLE`. Because eSEND fails
   closed, a dead scanner stops uploads rather than letting files through.

A hosted scanning service (for example Microsoft Defender for Storage, or a commercial scanning API) is an option if
the chosen object storage offers it. It would be one more adapter in `src/lib/storage.ts` behind the same
`scanUpload()` call, but ClamAV needs no contract and no data leaves the hosting environment.
