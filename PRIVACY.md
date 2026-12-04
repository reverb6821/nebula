# Privacy and security

Nebula Dock is an open source desktop app that shows and manages resources on
the computer it runs on. This document explains what the app reads, what it
does not read, what it stores, when the network is involved, and who is
responsible for how it is used. The same information is available in the app
under Preferences > Privacy & security.

## In short

- Nebula Dock runs entirely on your computer. It has no server, no account, no
  telemetry, no analytics, no crash reports and no update checks.
- It reads system information only to show it to you, and only while the app
  is open.
- It is open source (MIT License) and intended for personal use on your own
  computer.
- You are responsible for how you use it and for the actions you take with it.
- It is not affiliated with Docker, Inc.

## What Nebula Dock reads

Everything is read locally with standard system tools and files. Nothing is
sent anywhere.

| Area | Source | What is read |
| --- | --- | --- |
| Processes | `ps`, `/proc/<pid>/statm` | PID, parent PID, user, priority, nice value, memory, CPU and memory use, state, CPU time, process name and the full command line |
| Services | `systemctl` | systemd service units, their state, whether they start at boot, and their description |
| Docker | `docker` CLI and `systemctl is-active docker.service` | Containers, images, CPU and memory statistics of running containers, and a container's log only when you open it |
| Resources | `/proc/stat`, `/proc/meminfo`, `/proc/net/dev`, `/proc/diskstats`, `/proc/loadavg`, `/proc/uptime`, `df` | CPU, memory, swap, total network bytes, disk read and write counters, mounted file systems, load average and uptime |
| Sensors | `sensors` (lm-sensors), `/sys/class/powercap/intel-rapl:0/energy_uj`, `nvidia-smi` | CPU and GPU temperature and power draw, only if these tools are installed |
| Session | `id -un` | The name of the current user, shown in the sidebar |

Command lines can contain arguments you typed, such as file paths or tokens.
Treat screenshots of the Processes page as private.

## What Nebula Dock does not read

- Your files and documents, except the alert log you choose to export (see
  below).
- Browser data, passwords, keyrings or SSH keys.
- The content of network traffic. Only the total number of bytes sent and
  received is read.
- The system journal or other system logs. The only logs read are Docker
  container logs, and only when you open them.
- Keyboard input, the screen or other windows.
- The environment variables or memory of other processes.

## What Nebula Dock stores

| Data | Where |
| --- | --- |
| Preferences: language, accent color, text size, line spacing, font, accessibility options, notification settings, pinned services and containers, list or grid view | `~/.local/share/com.nebula.dock/` |
| Alert log export, only when you press Export in Alerts | `~/Documents/nebula-alerts/` |
| Container log, only when you press the download button in the log viewer | Where your system saves downloads |

Alerts are kept in memory while the app is open and are not saved to disk.
There are no accounts, identifiers or usage statistics. Deleting
`~/.local/share/com.nebula.dock/` resets the preferences.

Alert notifications are shown through your desktop's notification system and
stay on your computer.

## Network

Nebula Dock never connects to the internet on its own. The app's content
security policy blocks every external resource, and the frontend can only talk
to the local app backend.

Some actions you start can use the network, outside Nebula Dock:

- **Pulling an image.** The Docker engine contacts the image registry (for
  example `docker.io` or `ghcr.io`). Nebula Dock only passes on your request
  to the local Docker engine.
- **Links in Preferences > About.** The source code and contact links open in
  your default web browser. Nebula Dock does not load them itself.

## Permissions and risk

Nebula Dock is a powerful tool. These actions change your system:

- **Ending processes, and changing their priority.** Unsaved work in that
  program is lost. Ending system processes can make the desktop or the
  computer unstable.
- **Starting, stopping, restarting, enabling or disabling services.** This can
  interrupt networking, sound, updates or login. Boot settings persist after a
  restart.
- **Removing containers and images.** Data kept inside a container and not on
  a volume is deleted permanently.
- **Docker access is root access.** Anyone who can use the Docker engine (for
  example members of the `docker` group) can control the whole system. Only
  add users you trust.

Destructive actions always ask for confirmation. Actions that need root
privileges ask for your password through polkit (`pkexec`), the system
authorization dialog. Nebula Dock never stores that password.

## Open source and intended use

Nebula Dock is free and open source software released under the
[MIT License](LICENSE). The source code is available at
<https://github.com/reverb6821/nebula>, so anyone can check what the app does.

It is intended for personal use, to monitor and manage the computer you are
using. It is not designed for managing other people's computers, shared or
multi-user servers, or production systems.

## Responsibility and disclaimer

Nebula Dock is provided "as is", without warranty of any kind, express or
implied. You are solely responsible for how you use it and for the actions you
take with it, including ending processes, changing services and deleting
containers or images. The authors are not liable for any damage, data loss or
downtime that results. The full terms are in the [license](LICENSE).

## No affiliation

Nebula Dock is an independent project. It is not affiliated with, endorsed by
or sponsored by Docker, Inc. "Docker" is a trademark of Docker, Inc., used here
only to describe the software Nebula Dock works with.

Other names mentioned in the app or in this document, such as Linux, systemd,
GNOME, Fedora, Nobara, NVIDIA and Intel, are trademarks of their respective
owners. Nebula Dock is not affiliated with any of them.

## Reporting a security issue

Please report vulnerabilities privately, not in a public issue. A private
contact is not published yet.
