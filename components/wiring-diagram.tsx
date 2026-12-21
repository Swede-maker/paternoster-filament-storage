"use client";

import { useEffect, useState } from "react";
import { Maximize2, X } from "lucide-react";
import type { WiringDiagram, WiringDevice } from "@/lib/wiring-diagrams";

const HEADER = 30;
const ROW = 22;
const PIN = 4;

/** Where a pin is on the edge of its device, and which way its wire leaves. */
function pinAt(device: WiringDevice, name: string) {
  for (const side of ["left", "right"] as const) {
    const i = (device.pins[side] ?? []).indexOf(name);
    if (i >= 0) {
      return {
        x: side === "left" ? device.x : device.x + device.w,
        y: device.y + HEADER + i * ROW + ROW / 2,
        out: side === "left" ? -1 : 1,
      };
    }
  }
  throw new Error(`${device.id} has no pin ${name}`);
}

const height = (device: WiringDevice) =>
  HEADER +
  Math.max(device.pins.left?.length ?? 0, device.pins.right?.length ?? 0) *
    ROW +
  6;

/** A drawing of what is connected to what, the way it is printed on the parts. Always on white, like a printed sheet. */
export function WiringDiagramView({ diagram }: { diagram: WiringDiagram }) {
  const [large, setLarge] = useState(false);
  useEffect(() => {
    if (!large) return;
    const close = (event: KeyboardEvent) =>
      event.key === "Escape" && setLarge(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [large]);
  const drawing = <Drawing diagram={diagram} />;
  return (
    <figure className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setLarge(true)}
        className="group relative overflow-hidden rounded-xl border border-border bg-white text-left focus-visible:outline-2 focus-visible:outline-primary"
        aria-label={`Enlarge the wiring diagram: ${diagram.caption}`}
      >
        {drawing}
        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-1 text-xs text-white">
          <Maximize2 className="h-3 w-3" aria-hidden="true" /> Enlarge
        </span>
      </button>
      <figcaption className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {diagram.legend.map((item) => (
          <span key={item.text} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4 rounded"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            {item.text}
          </span>
        ))}
      </figcaption>
      {large && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={diagram.caption}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3"
          onClick={() => setLarge(false)}
        >
          <button
            type="button"
            onClick={() => setLarge(false)}
            className="absolute top-3 right-3 rounded-full bg-white p-2 text-slate-900"
            aria-label="Close"
            autoFocus
          >
            <X className="h-5 w-5" />
          </button>
          <div
            className="max-h-full w-full max-w-6xl overflow-auto rounded-xl bg-white"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Never narrower than this, so that the text can be read on a phone, which scrolls it sideways. */}
            <div style={{ minWidth: diagram.width * 1.3 }}>{drawing}</div>
          </div>
        </div>
      )}
    </figure>
  );
}

function Drawing({ diagram }: { diagram: WiringDiagram }) {
  const devices = new Map(diagram.devices.map((d) => [d.id, d]));
  const bottom =
    Math.max(
      ...diagram.devices.map((d) => d.y + height(d)),
      ...(diagram.switches ? [diagram.switches.y + 96] : []),
    ) + (diagram.below ?? 12);
  return (
    <svg
      viewBox={`0 0 ${diagram.width} ${bottom}`}
      className="h-auto w-full"
      role="img"
      aria-label={diagram.caption}
    >
      {diagram.wires.map((wire, i) => {
        const a = pinAt(devices.get(wire.from[0])!, wire.from[1]);
        const b = pinAt(devices.get(wire.to[0])!, wire.to[1]);
        const lane = wire.lane ?? (a.x + b.x) / 2;
        const points = [
          [a.x, a.y],
          [lane, a.y],
          [lane, b.y],
          [b.x, b.y],
        ];
        return (
          <g key={i}>
            <polyline
              points={points.map((p) => p.join(",")).join(" ")}
              fill="none"
              stroke={wire.color}
              strokeWidth={2.4}
              strokeLinejoin="round"
              strokeDasharray={wire.dashed ? "6 4" : undefined}
            />
            {wire.label && (
              <text
                x={lane + 4}
                y={(a.y + b.y) / 2}
                fontSize={10}
                fill="#475569"
                dominantBaseline="middle"
              >
                {wire.label}
              </text>
            )}
          </g>
        );
      })}
      {diagram.devices.map((device) => (
        <g key={device.id}>
          <rect
            x={device.x}
            y={device.y}
            width={device.w}
            height={height(device)}
            rx={8}
            fill={device.fill ?? "#f1f5f9"}
            stroke="#334155"
            strokeWidth={1.4}
          />
          <text
            x={device.x + device.w / 2}
            y={device.y + 13}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill="#0f172a"
          >
            {device.label}
          </text>
          {device.sub && (
            <text
              x={device.x + device.w / 2}
              y={device.y + 25}
              textAnchor="middle"
              fontSize={9}
              fill="#475569"
            >
              {device.sub}
            </text>
          )}
          {(["left", "right"] as const).flatMap((side) =>
            (device.pins[side] ?? []).map((name) => {
              const p = pinAt(device, name);
              return (
                <g key={`${side}-${name}`}>
                  {device.through && side === "left" && (
                    <line
                      x1={device.x}
                      x2={device.x + device.w}
                      y1={p.y}
                      y2={p.y}
                      stroke="#94a3b8"
                      strokeWidth={1.4}
                    />
                  )}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={PIN}
                    fill="#fff"
                    stroke="#334155"
                    strokeWidth={1.4}
                  />
                  {!(device.through && side === "right") && (
                    <text
                      x={
                        device.through
                          ? device.x + device.w / 2
                          : p.x - p.out * 8
                      }
                      y={p.y}
                      textAnchor={
                        device.through
                          ? "middle"
                          : side === "left"
                            ? "start"
                            : "end"
                      }
                      dominantBaseline="middle"
                      fontSize={10.5}
                      fill="#0f172a"
                      // Clears the line that joins the two sides.
                      stroke={device.through ? device.fill : undefined}
                      strokeWidth={device.through ? 6 : undefined}
                      paintOrder="stroke"
                    >
                      {name.replace(/#\d+$/, "")}
                    </text>
                  )}
                </g>
              );
            }),
          )}
        </g>
      ))}
      {diagram.switches && (
        <g>
          {diagram.switches.items.map((s, i) => {
            const x = diagram.switches!.x + i * 52;
            const y = diagram.switches!.y;
            const on = s.state === "on";
            const fixed = s.state !== "any";
            return (
              <g key={s.name}>
                <rect
                  x={x}
                  y={y}
                  width={40}
                  height={64}
                  rx={6}
                  fill={fixed ? "#dbeafe" : "#f1f5f9"}
                  stroke="#334155"
                  strokeWidth={1.4}
                />
                <rect
                  x={x + 10}
                  y={fixed ? (on ? y + 8 : y + 32) : y + 20}
                  width={20}
                  height={24}
                  rx={3}
                  fill={fixed ? "#1d4ed8" : "#94a3b8"}
                />
                <text
                  x={x + 20}
                  y={y + 78}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="#0f172a"
                >
                  {s.name}
                </text>
                <text
                  x={x + 20}
                  y={y + 92}
                  textAnchor="middle"
                  fontSize={9.5}
                  fill="#475569"
                >
                  {s.note}
                </text>
              </g>
            );
          })}
          <text
            x={diagram.switches.x - 6}
            y={diagram.switches.y + 18}
            textAnchor="end"
            fontSize={10}
            fill="#475569"
          >
            ON
          </text>
          <text
            x={diagram.switches.x - 6}
            y={diagram.switches.y + 50}
            textAnchor="end"
            fontSize={10}
            fill="#475569"
          >
            OFF
          </text>
        </g>
      )}
    </svg>
  );
}
