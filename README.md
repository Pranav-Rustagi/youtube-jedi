# youtube-jedi

[![npm version](https://img.shields.io/npm/v/youtube-jedi.svg)](https://www.npmjs.com/package/youtube-jedi)
[![npm downloads](https://img.shields.io/npm/dm/youtube-jedi.svg)](https://www.npmjs.com/package/youtube-jedi)
[![license](https://img.shields.io/npm/l/youtube-jedi.svg)](LICENSE.md)

Download YouTube videos and playlists straight from your terminal — pick a quality, pull audio-only, or grab a whole playlist in one command.

## Quick start

```bash
npm i -g youtube-jedi
jedi video <video-url>
```

That's it — you'll be prompted for a quality, and the download starts.

## Features
- Single videos or full playlists, one command either way
- Preview details (title, views, upload date, video count) before committing to a download
- Pick an exact resolution, or get prompted interactively
- Audio-only extraction with automatic mp3 conversion — ffmpeg is bundled, nothing else to install

## Requirements
- Node.js 18 or later

## Installation

```bash
npm i -g youtube-jedi
```

```bash
yarn global add youtube-jedi
```

## Usage

- **Preview before downloading**
    ```bash
    jedi video --info <video-url>
    jedi playlist --info <playlist-url>
    ```

- **Download**
    ```bash
    jedi video <video-url>
    jedi playlist <playlist-url>
    ```

- **Download at a specific quality**
    ```bash
    jedi video --quality=<quality> <video-url>
    jedi playlist --quality=<quality> <playlist-url>
    ```

- **Audio only**
    ```bash
    jedi video --audioonly <video-url>
    jedi playlist --audioonly <playlist-url>
    ```

- **Help & version** (standalone, no url needed)
    ```bash
    jedi --help
    jedi --version
    ```

## Options

| Option | Alias | Use | Syntax |
| ---- | ------- | ---- | ---- |
| `--info` | `-i` | Preview video/playlist details | `jedi [video/playlist] --info <url>` |
| `--quality` | `-q` | Download at a specific resolution | `jedi [video/playlist] --quality=<quality> <url>` |
| `--audioonly` | `-ao` | Download audio only, converted to mp3 | `jedi [video/playlist] --audioonly <url>` |
| `--help` | `-h` | Show usage help | `jedi --help` |
| `--version` | `-v` | Show installed version | `jedi --version` |

## Issues & Contributing
Found a bug or have a feature request? [Open an issue](https://github.com/Pranav-Rustagi/youtube-jedi/issues). PRs are welcome.

## License
[MIT](https://choosealicense.com/licenses/mit/)

## Author
[Pranav Rustagi](https://github.com/pranav-rustagi)
