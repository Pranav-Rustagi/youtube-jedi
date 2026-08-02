#!/usr/bin/env node

const moduleData = require("../package.json");
const { parseArgv, checkForUpdate, showHelp, ColorLog } = require("./utilities");
const { displayVideoInfo, downloadVideo, displayPlaylistInfo, downloadPlaylist, cleanupActiveFiles } = require("./download");

process.on("SIGINT", () => {
    cleanupActiveFiles();
    process.stdout.write("\n\x1B[?25h");
    process.exit(130);
});

(async () => {
    try {
        process.env["YTDL_NO_UPDATE"] = true;
        process.env["YTDL_NO_DEBUG_FILE"] = true;

        // @distube/ytdl-core bug: with debug files disabled it dumps the whole player script into this warning.
        const originalWarn = console.warn;
        console.warn = (...args) => {
            if (typeof args[0] === "string" && (args[0].includes("ytdl-core/issues/144") || args[0].includes("Debug file saving is disabled"))) return;
            originalWarn(...args);
        };

        process.stdout.write("\x1B[?25l");

        await checkForUpdate();

        const args = parseArgv();

        if (args.flags.help) {
            showHelp();
            return;
        }

        if (args.flags.version) {
            console.log(`\n${ColorLog.primary("youtube-jedi", true)} version ${ColorLog.bold(moduleData.version)}`);
            return;
        }

        if (args.type === "video") {
            if (args.flags.info) {
                await displayVideoInfo(args.url);
            } else {
                await downloadVideo(args.url, args.flags);
                console.log();
            }
        } else if (args.type === "playlist") {
            if (args.flags.info) {
                await displayPlaylistInfo(args.url);
            } else {
                await downloadPlaylist(args.url, args.flags);
            }
        }
    } catch ({ message, reason }) {
        switch (message) {
            case "INVALID_CMD": {
                console.log(`\n${ColorLog.error("Invalid command!!!")} 😫\n\nRun ${ColorLog.bold(" jedi --help ")} to know how to use youtube-jedi`);
                return;
            }
            case "RESOLUTION_NOT_SUPPORTED": {
                console.error(`\n${ColorLog.error("Resolution not supported!!!")} 😫\n\nChoose a valid resolution`);
                return;
            }
            case "ENOTFOUND": {
                console.error(`\n${ColorLog.error("Internet connection unavailable!!!")} 😫`);
                return;
            }
            case "INVALID_URL": {
                console.error(`\n${ColorLog.error("Invalid URL!!!")} 😫\n\nPlease try with a valid URL`);
                return;
            }
            case "VIDEO_UNAVAILABLE": {
                console.error(`\n${ColorLog.error("Video unavailable!!!")} 😫\n\n${reason || "This video cannot be played."}`);
                return;
            }
            case "VIDEO_INFO_FETCH_FAILED": {
                console.error(`\n${ColorLog.error("Failed to fetch video info!!!")} 😫\n\n${reason || "Please try again later"}`);
                return;
            }
            case "DOWNLOAD_FAILED": {
                console.error(`\n${ColorLog.error("Download failed due to some reason!!!")} 😫\n\nPlease try again later`);
                return;
            }
            case "FILE_NOT_FOUND": {
                console.error(`\n${ColorLog.error("File not found!!!")} 😫`);
                return;
            }
            case "PLAYLIST_FETCH_FAILED": {
                console.error(`\n${ColorLog.error("Failed to fetch playlist data!!!")} 😫\n\nPlease try again later`);
                return;
            }
        }
    } finally {
        process.stdout.write("\n\x1B[?25h");
    }
})();