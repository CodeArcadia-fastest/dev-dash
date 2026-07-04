# dev-dash

`dev-dash` is a colorful terminal dashboard for developers. It combines live
system stats, Docker container status, network latency checks, and a simple
todo list into one compact TUI.

## Features

- Live CPU and memory gauges
- Docker container overview with a graceful fallback when Docker is not running
- TCP-based latency checks for common hosts
- Todo list loaded from `todos.json`
- Keyboard controls for quick refresh and exit

## Requirements

- Node.js 16 or newer
- A terminal that supports TUI rendering well, such as Windows Terminal,
  iTerm2, or a modern Linux terminal

## Quick Start

```bash
npm install
npm start
```

If you install the package globally, the `bin` entry exposes the `dev-dash`
command:

```bash
npm install -g .
dev-dash
```

## Controls

- `r` refreshes the dashboard immediately
- `q` exits the app
- `Esc` also exits the app
- `Ctrl+C` exits the app

## Data Sources

- CPU usage is calculated from an `os.cpus()` delta sample
- Memory usage comes from the built-in `os` module
- Latency checks use raw TCP connections instead of the system `ping` command
- Docker data comes from `docker ps --format`
- Todos are read from `todos.json`; if the file is missing, the app creates a
  sample file automatically

## Customization

You can adjust the dashboard directly in `index.js`:

- `REFRESH_MS` controls the refresh interval
- `PING_TARGETS` defines which hosts are checked
- `NEON` contains the theme colors
- `todos.json` defines the todo items in `{ "text": string, "done": boolean }`
  format

## Project Structure

- `index.js` main TUI application
- `todos.json` sample todo data
- `package.json` project metadata and scripts

## Tech Stack

- Node.js
- [blessed](https://github.com/chjj/blessed)
- [blessed-contrib](https://github.com/yaronn/blessed-contrib)
- [chalk](https://github.com/chalk/chalk)

## Roadmap Ideas

- Add a config file for theme and host customization
- Support Docker Compose or Podman backends
- Add more widgets, such as GitHub notifications or weather
- Export the dashboard as an image or recording for sharing

