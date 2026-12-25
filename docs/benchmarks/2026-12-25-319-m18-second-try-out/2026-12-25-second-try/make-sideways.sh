# A lossless copy of the committed pinball-static.mp4 stored sideways, 1280x720, with the tag the tablet writes
# (display rotation -90: the player turns it a quarter turn clockwise). The new clips are not touched.
# usage: bash make-sideways.sh  ->  test-clips/pinball-static-sideways.mp4, out/sideways.txt
cd "$(dirname "$0")"; mkdir -p test-clips; V=${ST_WT:-D:/kalwalt-github/webarkit-wt/second-try}/examples/videos/pinball-static.mp4; O=test-clips/pinball-static-sideways.mp4
ffmpeg -v error -y -i "$V" -an -vf transpose=cclock -fps_mode passthrough -enc_time_base:v demux -c:v libx264 -qp 0 -preset veryfast test-clips/untagged.mp4 || exit 1
# The option counts as ffprobe does: -90 is a quarter turn clockwise. The upright decode below must have the committed clip's hash.
ffmpeg -v error -y -display_rotation:v:0 -90 -i test-clips/untagged.mp4 -c copy $O || exit 1
rm test-clips/untagged.mp4
{ for x in "$V" $O; do echo "$x $(sha256sum < "$x" | cut -c1-64)"; ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames,pix_fmt,color_range,color_space:stream_side_data=rotation -of compact "$x"
    echo "   decoded upright by ffmpeg, no filter, all frames: $(ffmpeg -v error -i "$x" -fps_mode passthrough -f rawvideo -pix_fmt yuvj420p - | sha256sum | cut -c1-64)"; done; } | tee out/sideways.txt
