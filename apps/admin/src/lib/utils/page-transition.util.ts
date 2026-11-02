import type { TenonConfig } from "#/lib/types/tenon-config.types.ts";
/*
 * Adapted from Animate UI TanStack PageTransition, commit c28163655493f98bff9dc0362301a6242f74a1fd.
 * MIT + Commons Clause License Condition
 *
 * Copyright (c) 2025 Elliot Sutton
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, and distribute the Software **as part of an application, website, or product**, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * ## Commons Clause Restriction
 *
 * You may use this Software, including for any commercial purpose, **so long as you do not sell or redistribute the components themselves in their original form—whether alone or in a bundle.**
 *
 * ## No Warranty
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { layoutPreferencesFieldsSchema } from "@tenon/contracts/schemas";

export type PageTransitionEffect = Exclude<
  TenonConfig["layout"]["pageTransition"],
  "none" | "random"
>;
type Frame = { width: number; top: number; bottom: number; x: number; y: number };
type EffectKeyframes = {
  opacity?: number[];
  filter?: string[];
  transform?: string[];
  transformOrigin?: string[];
  clipPath?: string[];
  transition: { duration: number; ease?: string | readonly number[] };
};
type EffectAnimation = { enter: EffectKeyframes; exit: EffectKeyframes };

const BLUR_PANEL = "blur(5px)";
const EASE = {
  out: [0.23, 1, 0.32, 1],
  leave: [0, 0, 0.58, 1],
  inOut: [0.77, 0, 0.175, 1],
  resize: [0.4, 0, 0.1, 1],
} as const;

const SLIDE = 60;
const BANDS = 5;
const BAND_STAGGER = 0.12;
const BAND_FRAMES = 16;

const still = (duration: number): EffectKeyframes => ({
  transform: ["none", "none"],
  transition: { duration },
});

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

// Keep the upstream sampled masks so each band's stagger remains native keyframe data.
function bandFrames(back: boolean, { top, bottom }: Frame) {
  const span = 1 - (BANDS - 1) * BAND_STAGGER;
  return Array.from({ length: BAND_FRAMES + 1 }, (_, frame) => {
    const t = frame / BAND_FRAMES;
    const points: string[] = [];
    for (let band = 0; band < BANDS; band++) {
      const progress = easeOutCubic(Math.min(1, Math.max(0, (t - band * BAND_STAGGER) / span)));
      const edge = back ? 100 : 0;
      const reach = back ? 100 - progress * 100 : progress * 100;
      const from = top + ((bottom - top) * band) / BANDS;
      const to = top + ((bottom - top) * (band + 1)) / BANDS;
      points.push(
        `${edge}% ${from}px`,
        `${reach}% ${from}px`,
        `${reach}% ${to}px`,
        `${edge}% ${to}px`,
      );
    }
    return `polygon(${points.join(", ")})`;
  });
}

const middle = ({ top, bottom }: Frame) => `50% ${(top + bottom) / 2}px`;

const EFFECTS: Record<
  PageTransitionEffect,
  (back: boolean, enter: Frame, exit: Frame) => EffectAnimation
> = {
  fade: () => ({
    enter: {
      opacity: [0, 1],
      filter: [BLUR_PANEL, "blur(0px)"],
      transition: { duration: 0.3, ease: EASE.out },
    },
    exit: {
      opacity: [1, 0],
      filter: ["blur(0px)", BLUR_PANEL],
      transition: { duration: 0.15, ease: EASE.leave },
    },
  }),
  slide: (back) => {
    const from = back ? -SLIDE : SLIDE;
    return {
      enter: {
        opacity: [0, 1],
        transform: [`translateX(${from}px)`, "none"],
        transition: { duration: 0.4, ease: EASE.out },
      },
      exit: {
        opacity: [1, 0],
        transform: ["none", `translateX(${-from}px)`],
        transition: { duration: 0.2, ease: EASE.leave },
      },
    };
  },
  push: (back) => {
    const from = back ? -100 : 100;
    return {
      enter: {
        transform: [`translateX(${from}%)`, "none"],
        transition: { duration: 0.5, ease: EASE.inOut },
      },
      exit: {
        transform: ["none", `translateX(${-from}%)`],
        transition: { duration: 0.5, ease: EASE.inOut },
      },
    };
  },
  zoom: (_, enter, exit) => ({
    enter: {
      opacity: [0, 1],
      transform: ["scale(0.94)", "none"],
      transformOrigin: [middle(enter), middle(enter)],
      transition: { duration: 0.4, ease: EASE.out },
    },
    exit: {
      opacity: [1, 0],
      transform: ["none", "scale(1.04)"],
      transformOrigin: [middle(exit), middle(exit)],
      transition: { duration: 0.2, ease: EASE.leave },
    },
  }),
  iris: (_, { width, top, bottom, x, y }) => {
    const radius = Math.hypot(Math.max(x, width - x), Math.max(y - top, bottom - y));
    return {
      enter: {
        clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
        transition: { duration: 0.6, ease: EASE.resize },
      },
      exit: still(0.6),
    };
  },
  wipe: (back) => ({
    enter: {
      clipPath: [back ? "inset(0 100% 0 0)" : "inset(0 0 0 100%)", "inset(0)"],
      transition: { duration: 0.5, ease: EASE.resize },
    },
    exit: {
      transform: ["none", `translateX(${back ? 8 : -8}%)`],
      transition: { duration: 0.5, ease: EASE.resize },
    },
  }),
  bands: (back, enter) => ({
    enter: {
      clipPath: bandFrames(back, enter),
      transition: { duration: 0.7, ease: "linear" },
    },
    exit: still(0.7),
  }),
  stack: (back, enter, exit) => {
    const distance = enter.bottom - enter.top;
    return {
      enter: {
        transform: [`translateY(${back ? -distance : distance}px)`, "none"],
        transition: { duration: 0.5, ease: EASE.resize },
      },
      exit: {
        transform: ["none", "scale(0.94)"],
        transformOrigin: [middle(exit), middle(exit)],
        opacity: [1, 0.6],
        transition: { duration: 0.5, ease: EASE.resize },
      },
    };
  },
  flow: (back) => {
    const from = back ? -30 : 30;
    return {
      enter: {
        opacity: [0, 1],
        transform: [`translateX(${from}%)`, "none"],
        filter: ["blur(12px)", "blur(0px)"],
        transition: { duration: 0.35, ease: EASE.out },
      },
      exit: {
        opacity: [1, 0],
        transform: ["none", `translateX(${-from}%)`],
        filter: ["blur(0px)", "blur(12px)"],
        transition: { duration: 0.25, ease: EASE.leave },
      },
    };
  },
  chop: (back, { top, bottom }) => ({
    enter: {
      clipPath: back
        ? [
            `polygon(0% ${top}px, -20% ${top}px, 0% ${bottom}px, 0% ${bottom}px)`,
            `polygon(0% ${top}px, 120% ${top}px, 100% ${bottom}px, 0% ${bottom}px)`,
          ]
        : [
            `polygon(100% ${top}px, 100% ${top}px, 100% ${bottom}px, 120% ${bottom}px)`,
            `polygon(-20% ${top}px, 100% ${top}px, 100% ${bottom}px, 0% ${bottom}px)`,
          ],
      transition: { duration: 0.55, ease: EASE.inOut },
    },
    exit: {
      transform: ["none", `translateX(${back ? 6 : -6}%)`],
      transition: { duration: 0.55, ease: EASE.inOut },
    },
  }),
};

const EFFECT_NAMES = layoutPreferencesFieldsSchema.shape.pageTransition.options.filter(
  (effect): effect is PageTransitionEffect =>
    effect !== "none" && effect !== "random" && effect !== "fade-up" && effect !== "fade-scale",
);

// Pick once per committed transition; both snapshots use this same result.
export function pickPageTransitionEffect(previous?: PageTransitionEffect): PageTransitionEffect {
  const choices = EFFECT_NAMES.filter((effect) => effect !== previous);
  return choices[Math.floor(Math.random() * choices.length)] ?? "fade";
}

// The registry's effects remain unchanged; only their timing is converted to native WAAPI units.
export function getPageTransitionAnimations(
  effect: PageTransitionEffect,
  back: boolean,
  enter: Frame,
  exit: Frame,
) {
  const animations = EFFECTS[effect](back, enter, exit);
  return { enter: toNativeAnimation(animations.enter), exit: toNativeAnimation(animations.exit) };
}

// Native WAAPI takes milliseconds and CSS easing strings, rather than the registry timing object.
function toNativeAnimation(animation: EffectKeyframes) {
  const { transition, ...keyframes } = animation;
  const { duration, ease = "linear" } = transition;
  const options: KeyframeAnimationOptions = {
    duration: duration * 1000,
    delay: 0,
    easing: typeof ease === "string" ? ease : `cubic-bezier(${ease.join(",")})`,
    fill: "both",
  };
  return { keyframes, options };
}
