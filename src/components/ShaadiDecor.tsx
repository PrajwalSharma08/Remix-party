"use client";

import React, { useEffect, useMemo } from "react";
import { ShaadiOccasionId } from "@/types/party";

interface ShaadiDecorProps {
  on: boolean;
  occasion: ShaadiOccasionId | null;
  burstKey: number;
  calm?: boolean;
}

type ParticleKind =
  | "petal"
  | "rose"
  | "leaf"
  | "jasmine"
  | "genda"
  | "sequin"
  | "confetti"
  | "bubble";

interface ParticleConfig {
  ambient: number;
  kinds: ParticleKind[];
  colors: string[];
  rise?: boolean;
}

const PARTICLE_MAP: Record<ShaadiOccasionId | "base", ParticleConfig> = {
  base: {
    ambient: 16,
    kinds: ["petal", "rose", "genda"],
    colors: ["#e63946", "#d00000", "#ff4d6d", "#ffb703", "#fb8500", "#ffd166"],
  },
  mehendi: {
    ambient: 16,
    kinds: ["leaf", "rose", "petal"],
    colors: ["#2d6a4f", "#40916c", "#ffc93c", "#ff4d6d", "#e63946"],
  },
  haldi: {
    ambient: 16,
    kinds: ["petal", "jasmine", "leaf", "genda"],
    colors: ["#ffd166", "#fb8500", "#fffdf7", "#74c69d", "#ffb703"],
  },
  sangeet: {
    ambient: 18,
    kinds: ["sequin", "rose"],
    colors: ["#ff5cc8", "#ffd166", "#c9a7ff", "#ffe8a3", "#ff2fd0"],
  },
  cocktail: {
    ambient: 14,
    kinds: ["bubble"],
    colors: ["#e9c46a"],
    rise: true,
  },
  baraat: {
    ambient: 18,
    kinds: ["genda", "rose", "petal", "confetti"],
    colors: ["#ffcc33", "#fb8500", "#e63946", "#ffd166", "#ffffff"],
  },
  afterparty: {
    ambient: 18,
    kinds: ["confetti"],
    colors: ["#ff2fd0", "#22e1ff", "#ffd166", "#c8ff00", "#a855f7"],
  },
};

function seeded(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function getToranType(occasion: ShaadiOccasionId | null) {
  if (!occasion || occasion === "baraat") return "marigold";
  if (occasion === "haldi") return "jasmine";
  if (occasion === "mehendi") return "leaf";
  if (occasion === "sangeet") return "lights";
  if (occasion === "cocktail") return "deco";
  return null;
}

export function ShaadiDecor({
  on,
  occasion,
  burstKey,
  calm = false,
}: ShaadiDecorProps) {
  useEffect(() => {
    const html = document.documentElement;
    if (on) {
      html.dataset.shaadi = occasion ?? "";
    } else {
      delete html.dataset.shaadi;
    }
    return () => {
      delete html.dataset.shaadi;
    };
  }, [on, occasion]);

  const config = PARTICLE_MAP[occasion ?? "base"];
  const ambientCount = calm ? Math.round(config.ambient * 0.55) : config.ambient;
  const showerCount = occasion === "cocktail" ? 40 : 54;

  const ambientItems = useMemo(() => {
    return Array.from({ length: ambientCount }, (_, i) => {
      const left = (seeded(i, 1) * 98).toFixed(1);
      const size = (10 + seeded(i, 2) * 14).toFixed(1);
      const duration = (8 + seeded(i, 3) * 9).toFixed(2);
      const delay = (-seeded(i, 4) * 12).toFixed(2);
      const drift = ((seeded(i, 5) - 0.5) * 160).toFixed(0);
      const spin = (1.6 + seeded(i, 6) * 2.2).toFixed(2);
      const kind = config.kinds[i % config.kinds.length];
      const color = config.colors[i % config.colors.length];
      return { left, size, duration, delay, drift, spin, kind, color };
    });
  }, [ambientCount, config]);

  const showerItems = useMemo(() => {
    if (burstKey === 0) return [];
    return Array.from({ length: showerCount }, (_, i) => {
      const left = (seeded(i + burstKey * 3, 11) * 98).toFixed(1);
      const size = (11 + seeded(i + burstKey * 3, 12) * 15).toFixed(1);
      const duration = (2.1 + seeded(i + burstKey * 3, 13) * 1.9).toFixed(2);
      const delay = (seeded(i + burstKey * 3, 14) * 0.45).toFixed(2);
      const drift = ((seeded(i + burstKey * 3, 15) - 0.5) * 220).toFixed(0);
      const spin = (1.3 + seeded(i + burstKey * 3, 16) * 1.8).toFixed(2);
      const kind = config.kinds[i % config.kinds.length];
      const color = config.colors[i % config.colors.length];
      return { left, size, duration, delay, drift, spin, kind, color };
    });
  }, [burstKey, showerCount, config]);

  if (!on) return null;

  const toran = getToranType(occasion);

  return (
    <>
      {/* Top Toran / Garland / Deco */}
      {toran === "deco" && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 -z-10"
        >
          <div className="mt-3 h-px bg-[#e9c46a]/55" />
          <div className="mt-[3px] h-px bg-[#e9c46a]/25" />
        </div>
      )}

      {toran === "lights" && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[56px] overflow-hidden"
        >
          <svg
            className="shaadi-toran"
            width="2860"
            height="56"
            viewBox="0 0 2860 56"
            fill="none"
          >
            {Array.from({ length: 26 }, (_, i) => {
              const x = i * 110;
              const bulbColors = ["#ffe8a3", "#ff9be0", "#c9a7ff"];
              return (
                <g key={i} transform={`translate(${x},0)`}>
                  <path
                    d="M0 5 Q55 38 110 5"
                    stroke="rgba(255,232,163,0.45)"
                    strokeWidth="2"
                  />
                  {[18, 36, 55, 74, 92].map((bx, bIdx) => {
                    const cy = bx === 55 ? 21 : bx === 36 || bx === 74 ? 17 : 11;
                    const fill = bulbColors[(i + bIdx) % bulbColors.length];
                    return (
                      <g
                        key={bx}
                        className="bulb"
                        style={{ animationDelay: `${((i + bIdx) % 5) * 0.4}s` }}
                      >
                        <circle cx={bx} cy={cy} r="5.5" fill={fill} opacity="0.28" />
                        <circle cx={bx} cy={cy} r="3" fill={fill} />
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {(toran === "marigold" || toran === "jasmine" || toran === "leaf") && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[64px] overflow-hidden"
        >
          <svg
            className="shaadi-toran"
            width="2860"
            height="64"
            viewBox="0 0 2860 64"
            fill="none"
          >
            {Array.from({ length: 26 }, (_, i) => {
              const x = i * 110;
              const primary =
                toran === "jasmine"
                  ? "#fffdf7"
                  : toran === "leaf"
                    ? "#40916c"
                    : "#fb8500";
              const secondary =
                toran === "jasmine"
                  ? "#ffd166"
                  : toran === "leaf"
                    ? "#ffc93c"
                    : "#ffd166";
              return (
                <g key={i} transform={`translate(${x},0)`}>
                  <path
                    d="M0 5 Q55 44 110 5"
                    stroke="rgba(255,209,102,0.5)"
                    strokeWidth="2"
                  />
                  <circle cx="22" cy="18" r="5" fill={primary} />
                  <circle cx="40" cy="24" r="5.5" fill={secondary} />
                  <circle cx="55" cy="26" r="7" fill={primary} />
                  <circle cx="70" cy="24" r="5.5" fill={secondary} />
                  <circle cx="88" cy="18" r="5" fill={primary} />
                  <circle cx="55" cy="40" r="4.5" fill="#d00000" />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Occasion Backdrops */}
      {occasion === "mehendi" && (
        <svg
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 h-full w-full opacity-[0.09]"
        >
          <defs>
            <pattern
              id="naux-mehendi"
              width="160"
              height="160"
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx="80"
                cy="80"
                r="62"
                fill="none"
                stroke="#ffc93c"
                strokeWidth="1.2"
              />
              <circle
                cx="80"
                cy="80"
                r="38"
                fill="none"
                stroke="#ffc93c"
                strokeWidth="1.2"
                strokeDasharray="6 6"
              />
              <path
                d="M80 18 L92 68 L142 80 L92 92 L80 142 L68 92 L18 80 L68 68 Z"
                fill="none"
                stroke="#ffc93c"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#naux-mehendi)" />
        </svg>
      )}

      {occasion === "haldi" && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div
            className="turmeric left-[4%] top-[10%] rounded-[44%_56%_62%_38%]"
            style={{ width: "38vmax", height: "38vmax" }}
          />
          <div
            className="turmeric right-[6%] top-[24%] rounded-[58%_42%_40%_60%]"
            style={{
              width: "30vmax",
              height: "30vmax",
              animationDelay: "-4s",
            }}
          />
          <div
            className="turmeric bottom-[6%] left-[18%] rounded-[48%_52%_36%_64%]"
            style={{
              width: "42vmax",
              height: "42vmax",
              animationDelay: "-8s",
            }}
          />
          <div
            className="turmeric bottom-[12%] right-[16%] rounded-[52%_48%_58%_42%]"
            style={{
              width: "24vmax",
              height: "24vmax",
              animationDelay: "-11s",
            }}
          />
        </div>
      )}

      {occasion === "sangeet" && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div
            className="spot left-[8%]"
            style={{ "--spot": "rgba(255, 92, 200, 0.22)" } as React.CSSProperties}
          />
          <div
            className="spot right-[8%]"
            style={
              {
                "--spot": "rgba(255, 214, 140, 0.16)",
                animationDelay: "-3.5s",
              } as React.CSSProperties
            }
          />
        </div>
      )}

      {occasion === "baraat" && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          {[
            { left: "14%", top: "26%", color: "#ffcc33", delay: "0s" },
            { left: "78%", top: "18%", color: "#ff6b00", delay: "1.3s" },
            { left: "52%", top: "34%", color: "#ffd166", delay: "2.6s" },
            { left: "88%", top: "52%", color: "#ff4d6d", delay: "3.7s" },
            { left: "28%", top: "58%", color: "#ffcc33", delay: "0.8s" },
          ].map((fw, idx) => (
            <div
              key={idx}
              className="firework"
              style={{ left: fw.left, top: fw.top, color: fw.color }}
            >
              {Array.from({ length: 14 }, (_, sIdx) => (
                <i
                  key={sIdx}
                  style={
                    {
                      "--a": `${(360 / 14) * sIdx}deg`,
                      animationDelay: fw.delay,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {occasion === "afterparty" && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div
            className="disco-blob -left-[15%] -top-[15%]"
            style={{ "--c": "rgba(255,47,208,0.22)" } as React.CSSProperties}
          />
          <div
            className="disco-blob -bottom-[20%] -right-[10%]"
            style={
              {
                "--c": "rgba(34,225,255,0.18)",
                animationDelay: "-5s",
              } as React.CSSProperties
            }
          />
          <div
            className="disco-blob left-[30%] top-[25%]"
            style={
              {
                "--c": "rgba(168,85,247,0.16)",
                animationDelay: "-9s",
              } as React.CSSProperties
            }
          />
          <div className="mirror-dots" />
          <div
            className="laser left-0"
            style={{ "--c": "#ff2fd0" } as React.CSSProperties}
          />
          <div
            className="laser left-[10%]"
            style={
              { "--c": "#22e1ff", animationDelay: "-2.2s" } as React.CSSProperties
            }
          />
          <div
            className="laser laser-r right-0"
            style={{ "--c": "#ff2fd0" } as React.CSSProperties}
          />
          <div
            className="laser laser-r right-[10%]"
            style={
              { "--c": "#22e1ff", animationDelay: "-3.1s" } as React.CSSProperties
            }
          />
        </div>
      )}

      {/* Ambient Floating Particles */}
      <div
        aria-hidden="true"
        className="shaadi-petals pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        {ambientItems.map((p, idx) => (
          <span
            key={idx}
            className={`shaadi-petal ${config.rise ? "rise" : ""}`}
            style={
              {
                left: `${p.left}%`,
                animationDuration: `${p.duration}s`,
                animationDelay: `${p.delay}s`,
                "--size": `${p.size}px`,
                "--drift": `${p.drift}px`,
                "--spin": `${p.spin}s`,
              } as React.CSSProperties
            }
          >
            <i
              className={p.kind}
              style={
                p.kind === "genda" || p.kind === "bubble"
                  ? undefined
                  : { backgroundColor: p.color }
              }
            />
          </span>
        ))}
      </div>

      {/* Burst Shower on Activation / Theme Switch */}
      {burstKey > 0 && (
        <div
          key={`shower-${burstKey}`}
          aria-hidden="true"
          className="shaadi-shower pointer-events-none fixed inset-0 z-40 overflow-hidden"
        >
          {showerItems.map((p, idx) => (
            <span
              key={idx}
              className={`shaadi-petal ${config.rise ? "rise" : ""}`}
              style={
                {
                  left: `${p.left}%`,
                  animationDuration: `${p.duration}s`,
                  animationDelay: `${p.delay}s`,
                  "--size": `${p.size}px`,
                  "--drift": `${p.drift}px`,
                  "--spin": `${p.spin}s`,
                } as React.CSSProperties
              }
            >
              <i
                className={p.kind}
                style={
                  p.kind === "genda" || p.kind === "bubble"
                    ? undefined
                    : { backgroundColor: p.color }
                }
              />
            </span>
          ))}
        </div>
      )}
    </>
  );
}
