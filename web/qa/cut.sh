#!/usr/bin/env bash
# Cuts the demo video from qa/record.mjs recordings. Run from web/.shots.
set -euo pipefail
R2=$(ls rec2/*.webm); R3=$(ls rec3/*.webm); V=video
E=(-c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r 30 -an)
seg(){ local out=$1 src=$2 ss=$3 t=$4 sp=$5; shift 5
  local inputs=(-ss $ss -t $t -i "$src") fc="[0:v]setpts=PTS/$sp,fps=30,scale=1280:720,setsar=1[v0]" last=v0 i=1
  while [ $# -gt 0 ]; do inputs+=(-loop 1 -t 60 -i "$V/$1.png"); fc="$fc;[$last][$i:v]overlay=0:0:enable='between(t,$2,$3)':shortest=1[v$i]"; last=v$i; i=$((i+1)); shift 3; done
  ffmpeg -v error -y "${inputs[@]}" -filter_complex "$fc" -map "[$last]" -t $(python3 -c "print($t/$sp)") "${E[@]}" "$V/$out.mp4"; }
card(){ ffmpeg -v error -y -loop 1 -t $2 -i $V/$1.png -vf "fps=30,scale=1280:720,fade=t=in:st=0:d=0.4,fade=t=out:st=$(python3 -c "print($2-0.4)"):d=0.4" "${E[@]}" $V/$1.mp4; }
card title 3; card end 4
seg s1 "$R2" 0.5 8 1
seg s2 "$R3" 1.5 21.5 1.6 c1 0.5 12.5
seg s3 "$R3" 23 25 1.25 c2 0.3 4.5 c3 5 10 c4 11.5 17
seg s4 "$R2" 38.5 11.5 1 c5 0.5 10.5
seg s5 "$R3" 48 15.5 1 c6 1 7 c7 8 15.5
printf "file '%s.mp4'\n" title s1 s2 s3 s4 s5 end > $V/list.txt
ffmpeg -v error -y -f concat -safe 0 -i $V/list.txt -c copy $V/yoink-demo-silent.mp4
ffprobe -v error -show_entries format=duration -of csv=p=0 $V/yoink-demo-silent.mp4
