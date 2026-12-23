"use client";
import { usePhotoMusic } from "@/components/music";
import { useScore } from "@/components/score-provider";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { MemoryLink } from "@/components/memory-link";
import {
  ArrowRight,
  ArrowLeft,
  ArrowDown,
  Landmark,
  Play,
  Pause,
  Volume2,
  VolumeX,
} from "lucide-react";
import { dateLabel } from "@/types/memory";
import { Couple, Mode, useLibrary } from "@/components/provider";
import { ActionLink } from "@/components/ui/button";

function HallFilm() {
  const score = useScore();
  const sound =
    score.enabled &&
    !score.blocked &&
    !score.prefs.paused &&
    !score.prefs.muted &&
    score.prefs.volume > 0;
  const ref = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"paused" | "playing" | "failed">(
    "paused",
  );

  useEffect(() => {
    const video = ref.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let resume = !motion.matches;
    const sync = () => {
      if (!visible || document.hidden) {
        video.pause();
      } else if (resume) {
        video.play().catch(() => {});
      }
    };
    const preference = () => {
      resume = !motion.matches;
      if (!resume) video.pause();
      else sync();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    const remember = () => {
      if (visible && !document.hidden) resume = !video.paused;
    };
    observer.observe(video);
    video.addEventListener("play", remember);
    video.addEventListener("pause", remember);
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", preference);
    return () => {
      observer.disconnect();
      video.removeEventListener("play", remember);
      video.removeEventListener("pause", remember);
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", preference);
    };
  }, []);

  const playing = status === "playing";
  const Icon = playing ? Pause : Play;
  return (
    <>
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        className="absolute inset-0 size-full object-cover"
        src={`${process.env.ENTRANCE_ASSET}.mp4`}
        poster={`${process.env.ENTRANCE_ASSET}.webp`}
        onTimeUpdate={({currentTarget: video}) => {
          const closeup = video.currentTime > 2.6 && video.currentTime < video.duration - 2.2;
          video.toggleAttribute("data-closeup", closeup);
        }}
        onPlaying={() => setStatus("playing")}
        onPause={() => setStatus("paused")}
        onError={() => setStatus("failed")}
      />
      <div className="film-controls">
        {status !== "failed" && (
          <button
            type="button"
            className="film-control"
            aria-label={`${playing ? "Pause" : "Play"} entrance film`}
            onClick={() => {
              const video = ref.current!;
              if (playing) video.pause();
              else video.play().catch(() => setStatus("failed"));
            }}
          >
            <Icon size={17} />
          </button>
        )}
        {!score.external && score.choices.length > 0 && (
          <button
            type="button"
            className="film-control"
            aria-label={sound ? "Pause entrance music" : "Play entrance music"}
            onClick={() => {
              if (sound) score.pause();
              else {
                score.prefer({
                  muted: false,
                  volume: score.prefs.volume || 0.35,
                });
                score.play();
              }
            }}
          >
            {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
        )}
      </div>
    </>
  );
}

export default function Entrance() {
  const { memories, user } = useLibrary();
  const score = useScore();
  const [index, setIndex] = useState(0);

  const count = memories.length + 1;
  const current = memories[index - 1];
  usePhotoMusic(current, memories, current ? index - 1 : memories.length - 1);
  const number = (n: number) => String(n).padStart(2, "0");
  return (
    <section
      className={current ? "hero" : "hero entrance-film"}
      aria-label="Museum entrance"
    >
      <div
        className="hero-picture absolute inset-0"
        key={current?.id ?? "hall"}
      >
        {current ? (
          <Image
            priority
            unoptimized
            fill
            src={current?.thumbnail ?? current?.image ?? "/hall.webp"}
            alt={current?.title ?? "A couple in a sunlit vaulted gallery"}
            className="object-cover"
          />
        ) : (
          <HallFilm />
        )}
      </div>
      <div className="shade" />
      <div className="intro" aria-live="polite">
        <div className="eyebrow label">{current?.location ?? <Couple />}</div>
        <h1
          key={current?.id ?? "hall"}
          className={current ? "slide-title" : ""}
        >
          {current?.title ?? "Afterglow"}
        </h1>
        <p>
          {current
            ? dateLabel(current.date, user.format)
            : "Some moments deserve to last forever."}
        </p>
        {current ? (
          <MemoryLink item={current} className="action">
            View memory <ArrowRight size={21} />
          </MemoryLink>
        ) : (
          <ActionLink
            href="/museum"
            onClick={() => {
              if (
                !score.external &&
                !score.enabled &&
                !score.prefs.paused &&
                score.prefs.mode === "Adaptive" &&
                score.choices.length
              )
                score.play();
            }}
          >
            Enter museum <ArrowRight size={21} />
          </ActionLink>
        )}
      </div>
      <div className="hero-foot label">
        <span className="flex items-center gap-3">
          <Landmark /> <Mode /> mode
        </span>
        <a className="discover" href="#collection">
          Explore <ArrowDown size={16} />
        </a>
        <div className="pager">
          <span>
            {number(index + 1)} <i /> {number(count)}
          </span>
          <button
            aria-label="Previous slide"
            onClick={() => setIndex((index + count - 1) % count)}
          >
            <ArrowLeft />
          </button>
          <button
            aria-label="Next slide"
            onClick={() => setIndex((index + 1) % count)}
          >
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}
