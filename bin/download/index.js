const fs = require("fs");
const ytdl = require("@distube/ytdl-core");
const ffmpeg = require('fluent-ffmpeg');
const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
const scrapePlaylist = require("../scraper");
const { ColorLog, getFileName, getUserInput, getAvailableFormats, plotProgress } = require("../utilities");

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const HIGH_WATER_MARK = 1 << 25; // 32MB stream buffer, avoids backpressure stalls vs Node's 16KB default

const safeUnlink = (file) => {
    if (fs.existsSync(file)) fs.unlinkSync(file);
};

const activeFiles = new Set();

const cleanupActiveFiles = () => {
    for (const file of activeFiles) {
        try {
            safeUnlink(file);
        } catch {}
    }
    activeFiles.clear();
};

const downloadStream = (url, format, filepath, onProgress) => {
    activeFiles.add(filepath);
    let stream, destination, settled = false;
    const promise = new Promise((resolve, reject) => {
        const fail = () => {
            settled = true;
            stream.destroy();
            destination.destroy();
            safeUnlink(filepath);
            activeFiles.delete(filepath);
            reject(new Error("DOWNLOAD_FAILED"));
        };

        stream = ytdl(url, { format, highWaterMark: HIGH_WATER_MARK })
            .on("error", fail)
            .on("progress", (_, downloaded, total) => {
                onProgress(downloaded, total);
            });

        destination = fs.createWriteStream(filepath);
        destination.on("error", fail).on("finish", () => {
            settled = true;
            activeFiles.delete(filepath);
            resolve();
        });

        stream.pipe(destination);
    });
    // No-op once settled, so cancelling an already-finished sibling stream is safe.
    promise.cancel = () => {
        if (!settled) stream.destroy(new Error("cancelled"));
    };
    return promise;
};

const reportProgress = (startTime, downloaded, total) => {
    const elapsedSeconds = (Date.now() - startTime) / 1000;
    const speed = elapsedSeconds > 0 ? downloaded / elapsedSeconds : 0;
    const eta = speed > 0 ? (total - downloaded) / speed : 0;
    plotProgress(downloaded / total * 100, speed, eta);
};

const fetchVideoInfo = async (url) => {
    let videoId;
    try {
        videoId = ytdl.getURLVideoID(url);
    } catch {
        throw new Error("INVALID_URL");
    }

    if (!ytdl.validateURL(url) || !ytdl.validateID(videoId)) {
        throw new Error("INVALID_URL");
    }

    try {
        return await ytdl.getInfo(url);
    } catch (err) {
        if (err.code === "ENOTFOUND") {
            throw new Error("ENOTFOUND");
        }
        // err.name is just "Error" here - ytdl-core's UnrecoverableError doesn't override it.
        if (err.constructor.name === "UnrecoverableError") {
            const unavailableError = new Error("VIDEO_UNAVAILABLE");
            unavailableError.reason = err.message;
            throw unavailableError;
        }
        const fetchError = new Error("VIDEO_INFO_FETCH_FAILED");
        fetchError.reason = err.message;
        throw fetchError;
    }
}

const displayVideoInfo = async (url) => {
    const dataObj = await fetchVideoInfo(url);
    const data = dataObj.videoDetails;

    console.info(`\n${ColorLog.label(" Title ")}\n${data.title}`);
    console.info(`\n${ColorLog.label(" Description ")}\n${data.description}`);
    console.info(`\n${ColorLog.label(" Category ")}\n${data.category}`);
    console.info(`\n${ColorLog.label(" Channel name ")}\n${data.author.name}`);
    console.info(`\n${ColorLog.label(" Channel link ")}\n${data.author.channel_url}`);
    console.info(`\n${ColorLog.label(" Upload date ")}\n${data.uploadDate}`);
    console.info(`\n${ColorLog.label(" Length ")}\n${data.lengthSeconds} seconds`);

    if (data.likes !== null && data.dislikes !== null) {
        console.info(`\n${ColorLog.label(" Likes ")}\n${data.likes}`);
        console.info(`\n${ColorLog.label(" Dislikes ")}\n${data.dislikes}`);
    }

    console.info(`\n${ColorLog.label(" Views ")}\n${data.viewCount}`);
}

const downloadVideo = async (url, options, directoryName) => {
    const video_data = await fetchVideoInfo(url);
    const formats = video_data.formats;

    if (options.quality === undefined && options.audioonly === false) {
        const availableFormats = getAvailableFormats(formats);
        process.stdout.write("\x1B[?25h");
        options.quality = await getUserInput(`Please enter the video quality ${ColorLog.bold("( " + availableFormats.join(" | ") + " )", true)}: \x1B[?25`);
        process.stdout.write("\x1B[?25l");

        if (availableFormats.includes(options.quality) === false) {
            throw new Error("RESOLUTION_NOT_SUPPORTED");
        }
    }

    let title = getFileName(video_data.videoDetails.title);

    console.info(`\n${ColorLog.bold(`Downloading "${video_data.videoDetails.title}"`)}\n`);

    if (options.audioonly) {
        const audioOnlyFormat = ytdl.chooseFormat(formats, { quality: "highest", filter: "audioonly" });
        if (audioOnlyFormat === undefined) {
            throw new Error("FILE_NOT_FOUND");
        }

        const toConvert = audioOnlyFormat?.container !== "mp3";
        let filename = `${title}.${audioOnlyFormat.container}`;

        if (toConvert) {
            filename = `.jedi${filename}`;
        }

        if (directoryName !== undefined) {
            filename = `${directoryName}/${filename}`;
        }

        const audioStartTime = Date.now();
        await downloadStream(url, audioOnlyFormat, filename, (downloaded, total) => reportProgress(audioStartTime, downloaded, total));

        if (toConvert) {
            process.stdout.write("\n\nProcessing...");

            let mp3File = `${title}.mp3`;
            if (directoryName !== undefined) {
                mp3File = `${directoryName}/${mp3File}`;
            }
            activeFiles.add(filename);
            activeFiles.add(mp3File);

            await new Promise((resolve, reject) => {
                const command = ffmpeg()
                    .input(filename)
                    .noVideo()
                    .toFormat("mp3")
                    .save(mp3File)
                    .on("error", () => {
                        safeUnlink(filename);
                        safeUnlink(mp3File);
                        activeFiles.delete(filename);
                        activeFiles.delete(mp3File);
                        reject(new Error("DOWNLOAD_FAILED"));
                    }).on("progress", () => {
                        process.stdout.write("\r\x1B[?25l");
                        process.stdout.write("Processing...");
                    }).on("end", () => {
                        process.stdout.write("\r\x1B[?25l");
                        process.stdout.write("Cleaning up...");
                        fs.unlinkSync(filename);
                        activeFiles.delete(filename);
                        activeFiles.delete(mp3File);
                        process.stdout.write("\r\x1B[?25l");
                        process.stdout.write("Download complete!!!");
                        resolve(command);
                    });
            });
        }
        return;
    }

    const audioVideoFormat = formats.find((format) => {
        return format.hasVideo && format.hasAudio && format.qualityLabel === options.quality && format.container === "mp4";
    });

    let newFileName = `${title}.mp4`;
    if (directoryName !== undefined) {
        newFileName = `${directoryName}/${newFileName}`;
    }

    if (audioVideoFormat !== undefined) {
        const startTime = Date.now();
        await downloadStream(url, audioVideoFormat, newFileName, (downloaded, total) => reportProgress(startTime, downloaded, total));
        process.stdout.write("\n\nDownload complete!!!");
        return;
    }

    const videoOnlyFormat = formats.find((format) => {
        return format.hasVideo && format.hasAudio === false && format.qualityLabel === options.quality;
    });

    const audioOnlyFormat = ytdl.chooseFormat(formats, { quality: "highestaudio", filter: "audioonly" });

    if (videoOnlyFormat === undefined || audioOnlyFormat === undefined) {
        throw new Error("RESOLUTION_NOT_SUPPORTED");
    }

    const file_id = getFileName(video_data.videoDetails.videoId);
    let videoOnlyFile = `.jedi_vid_${file_id}.${videoOnlyFormat.container}`;
    let audioOnlyFile = `.jedi_aud_${file_id}.${audioOnlyFormat.container}`;

    if (directoryName !== undefined) {
        videoOnlyFile = `${directoryName}/${videoOnlyFile}`;
        audioOnlyFile = `${directoryName}/${audioOnlyFile}`;
    }

    const combinedStartTime = Date.now();
    let videoBytes = { downloaded: 0, total: 0 };
    let audioBytes = { downloaded: 0, total: 0 };
    const reportCombinedProgress = () => {
        const downloaded = videoBytes.downloaded + audioBytes.downloaded;
        const total = videoBytes.total + audioBytes.total;
        if (total > 0) reportProgress(combinedStartTime, downloaded, total);
    };

    const videoDownload = downloadStream(url, videoOnlyFormat, videoOnlyFile, (downloaded, total) => {
        videoBytes = { downloaded, total };
        reportCombinedProgress();
    });
    const audioDownload = downloadStream(url, audioOnlyFormat, audioOnlyFile, (downloaded, total) => {
        audioBytes = { downloaded, total };
        reportCombinedProgress();
    });

    try {
        await Promise.all([videoDownload, audioDownload]);
    } catch (err) {
        videoDownload.cancel();
        audioDownload.cancel();
        await Promise.allSettled([videoDownload, audioDownload]);
        safeUnlink(videoOnlyFile);
        safeUnlink(audioOnlyFile);
        activeFiles.delete(videoOnlyFile);
        activeFiles.delete(audioOnlyFile);
        throw err;
    }

    activeFiles.add(videoOnlyFile);
    activeFiles.add(audioOnlyFile);
    activeFiles.add(newFileName);

    process.stdout.write("\n\n");

    await new Promise((resolve, reject) => {
        const command = ffmpeg()
            .input(videoOnlyFile)
            .input(audioOnlyFile)
            .outputOptions(["-c:v libx264", "-c:a aac", "-map 0:v:0", "-map 1:a:0"])
            .format("mp4")
            .save(newFileName)
            .on("error", () => {
                safeUnlink(videoOnlyFile);
                safeUnlink(audioOnlyFile);
                safeUnlink(newFileName);
                activeFiles.delete(videoOnlyFile);
                activeFiles.delete(audioOnlyFile);
                activeFiles.delete(newFileName);
                reject(new Error("DOWNLOAD_FAILED"));
            }).on("progress", () => {
                process.stdout.write("\r\x1B[?25l");
                process.stdout.write("Processing...");
            }).on("end", () => {
                process.stdout.write("\r\x1B[?25l");
                process.stdout.write("Cleaning up...");
                fs.unlinkSync(videoOnlyFile);
                fs.unlinkSync(audioOnlyFile);
                activeFiles.delete(videoOnlyFile);
                activeFiles.delete(audioOnlyFile);
                activeFiles.delete(newFileName);
                process.stdout.write("\r\x1B[?25l");
                process.stdout.write("Download complete!!!");
                resolve(command);
            })
    });
}

const displayPlaylistInfo = async (url) => {
    const data = await scrapePlaylist(url);

    console.info(`\n${ColorLog.label(" Title ")}\n${data.title}`);
    console.info(`\n${ColorLog.label(" Channel Name ")}\n${data.channelName}`);
    console.info(`\n${ColorLog.label(" Channel Link ")}\n${data.channelUrl}`);
    console.info(`\n${ColorLog.label(" Video Count ")}\n${data.videoCount}`);
    console.info(`\n${ColorLog.label(" Views ")}\n${data.viewCount}`);
    console.info(`\n${ColorLog.label(" Last Updated ")}\n${data.lastUpdated}`);

    console.info(`\n${ColorLog.label(" Videos ")}\n`);

    console.info(`${ColorLog.bold("│‾" + '‾'.repeat(5) + "‾│‾" + '‾'.repeat(100) + "‾│‾" + '‾'.repeat(15) + "‾│‾" + '‾'.repeat(15) + "‾│")}`);
    console.info(`${ColorLog.bold("│ " + "S.No.".padStart(5) + " │ " + "Title".padEnd(100) + " │ " + "Views".padStart(15) + " │ " + "Uploaded".padStart(15) + " │")}`);
    console.info(`${ColorLog.bold("│_" + '_'.repeat(5) + "_│_" + '_'.repeat(100) + "_│_" + '_'.repeat(15) + "_│_" + '_'.repeat(15) + "_│")}`);

    for (let i = 0; i < data.videos.length; i++) {
        let { title, viewCount, uploaded } = data.videos[i];
        if (title.length > 95) {
            title = title.substr(0, 95) + "...";
        }

        console.info(`${ColorLog.bold("│ " + '\u00A0'.repeat(5) + " │ " + '\u00A0'.repeat(100) + " │ " + '\u00A0'.repeat(15) + " │ " + '\u00A0'.repeat(15) + " │")}`);
        console.info(`${ColorLog.bold("│ " + (i + 1).toString().padStart(5) + " │ " + title.padEnd(100) + " │ " + viewCount.padStart(15) + " │ " + uploaded.padStart(15) + " │")}`);
    }
    console.info(`${ColorLog.bold("│_" + '_'.repeat(5) + "_│_" + '_'.repeat(100) + "_│_" + '_'.repeat(15) + "_│_" + '_'.repeat(15) + "_│")}`);
}

const downloadPlaylist = async (url, options) => {
    const data = await scrapePlaylist(url);

    const folderName = getFileName(data.title);
    if (!fs.existsSync(folderName)) {
        fs.mkdirSync(folderName);
    }

    for (const video of data.videos) {
        await downloadVideo(video.url, options, folderName);
        console.log();
    }
}

module.exports = {
    displayVideoInfo,
    downloadVideo,
    displayPlaylistInfo,
    downloadPlaylist,
    cleanupActiveFiles
};