# Performance

Measured on the installed release build 1.0.0 on 21 December 2026. The PC has 4 processor cores, 4 GB of memory and one 1920 x 1080 screen, and had about 400 MB of memory free.

| Aim | Measured | Met |
|---|---|---|
| Start in under 3 seconds | 1.8 seconds from start to the first picture, on empty data (one start) | Yes |
| Under 100 MB of memory | SuperDock's own process uses 15 MB. With the web view's six processes it is 230 to 310 MB private | No |
| Processor use near zero when idle | Not confirmed. The PC was in use the whole time. The quietest 6 seconds showed about 1% of the PC, and pointing at or using SuperDock 5 to 25% | Unknown |
| 60 pictures a second | Not measured | Unknown |

| Size | |
|---|---|
| Installer | 4.3 MB |
| Installed | 13.7 MB, plus the web view that Windows 11 already has |

| Work | Time |
|---|---|
| Storage scan of ten cache folders | 17 seconds, from 33 before the folders were read side by side |
| Search 27,000 names | 0.1 seconds |
| Most questions to Windows | Under 50 ms |
| 720p copy of a 3.5 second recording | 0.7 seconds |

## Why the memory aim is not met

The page is drawn by the web view of Windows. It starts a browser process, a graphics process, a page process and helpers, and most of the memory is theirs. The graphics process holds the picture of one window that covers the screen, and it grows with use and shrinks again. Meeting 100 MB would mean drawing the whole interface without a web view, which is a rewrite of the interface.

## Measure again

`cargo bench -p superdock-core` times the file, picture, search and PDF work. It was not run for this version. For memory and processor use, add up the SuperDock process and the `msedgewebview2.exe` processes under it.
