import { VEHICLE_PROFILES, type VehicleVariant } from './vehicleCatalog';

type Props = {
  readonly variant: VehicleVariant;
  readonly night?: boolean;
  readonly emergency?: boolean;
  readonly stopped?: boolean;
  readonly turning?: boolean;
  readonly scale?: number;
  readonly detail?: 'high' | 'low';
};

/**
 * Detailed top-down/isometric vehicle sprite. The vehicle points toward +X;
 * callers rotate the group to the road heading. Geometry is shared from the
 * vehicle catalogue so 2D and 3D renderers agree on proportions.
 */
export const VehicleSprite = ({
  variant,
  night = false,
  emergency = false,
  stopped = false,
  turning = false,
  scale = 1,
  detail = 'high',
}: Props) => {
  const profile = VEHICLE_PROFILES[variant];
  const L = profile.length;
  const W = profile.width;
  const hl = L / 2;
  const hw = W / 2;
  const cabinL = L * profile.cabinRatio;
  const cabinX = -L * 0.04;
  const wheelPositions = [-hl * 0.62, hl * 0.62];

  return (
    <g transform={`scale(${scale})`} style={{ pointerEvents: 'none' }}>
      {/* soft ground shadow */}
      <ellipse cx={0.4} cy={2} rx={hl * 0.96} ry={hw * 0.72} fill="rgba(3,8,13,0.42)" />

      {/* four wheels with hubs */}
      {wheelPositions.flatMap((wx) =>
        [-1, 1].map((side) => (
          <g key={`wheel-${wx}-${side}`}>
            <rect
              x={wx - L * 0.11}
              y={side * (hw + 0.2) - 1}
              width={L * 0.22}
              height="2.2"
              rx="0.9"
              fill="#121820"
              stroke="#05090d"
              strokeWidth="0.3"
            />
            {detail === 'high' && (
              <rect x={wx - 0.5} y={side * (hw + 0.2) - 0.35} width="1" height="0.7" rx="0.3" fill="#5b6770" />
            )}
          </g>
        )),
      )}

      {/* lower chassis */}
      <rect
        x={-hl}
        y={-hw}
        width={L}
        height={W}
        rx={Math.min(2.6, hw)}
        fill="#24303a"
        stroke="#121b23"
        strokeWidth="0.5"
      />
      {/* main body with lighter upper highlight */}
      <path
        d={`M ${-hl + 1} ${-hw + 0.7} L ${hl - 1} ${-hw + 0.7} Q ${hl} ${-hw + 0.7} ${hl} ${-hw + 2} L ${hl} ${hw - 2} Q ${hl} ${hw - 0.7} ${hl - 1} ${hw - 0.7} L ${-hl + 1} ${hw - 0.7} Q ${-hl} ${hw - 0.7} ${-hl} ${hw - 2} L ${-hl} ${-hw + 2} Q ${-hl} ${-hw + 0.7} ${-hl + 1} ${-hw + 0.7} Z`}
        fill={profile.body}
        stroke="#17232d"
        strokeWidth="0.65"
      />
      <path
        d={`M ${-hl + 2} ${-hw + 1.4} L ${hl - 2} ${-hw + 1.4}`}
        stroke={profile.accent}
        strokeWidth="0.7"
        opacity="0.75"
      />
      {/* bonnet and boot panel lines */}
      <path
        d={`M ${cabinX + cabinL / 2 + 1} ${-hw + 1.2} h ${hl - cabinX - cabinL / 2 - 2.2} M ${-hl + 2} ${-hw + 1.2} h ${cabinX - cabinL / 2 - hl + 2.6}`}
        stroke="#ffffff"
        strokeWidth="0.4"
        opacity="0.3"
      />

      {/* raised cabin */}
      <rect
        x={cabinX - cabinL / 2}
        y={-hw + 0.9}
        width={cabinL}
        height={W - 1.8}
        rx={Math.min(1.6, hw * 0.4)}
        fill={profile.roof}
        stroke="#17232d"
        strokeWidth="0.5"
      />
      {/* windshield (front) + rear glass + side windows */}
      <path
        d={`M ${cabinX + cabinL / 2 - 1.6} ${-hw + 1.3} L ${cabinX + cabinL / 2 - 0.4} ${-hw + 2.2} L ${cabinX + cabinL / 2 - 0.4} ${hw - 2.2} L ${cabinX + cabinL / 2 - 1.6} ${hw - 1.3} Z`}
        fill={profile.glass}
        opacity="0.95"
        stroke="#17232d"
        strokeWidth="0.25"
      />
      <path
        d={`M ${cabinX - cabinL / 2 + 0.6} ${-hw + 1.5} L ${cabinX - cabinL / 2 + 1.5} ${-hw + 2.4} L ${cabinX - cabinL / 2 + 1.5} ${hw - 2.4} L ${cabinX - cabinL / 2 + 0.6} ${hw - 1.5} Z`}
        fill={profile.glass}
        opacity="0.85"
        stroke="#17232d"
        strokeWidth="0.25"
      />
      <rect
        x={cabinX - cabinL * 0.3}
        y={-hw + 1.1}
        width={cabinL * 0.6}
        height="0.9"
        fill={profile.glass}
        opacity="0.8"
      />
      <rect
        x={cabinX - cabinL * 0.3}
        y={hw - 2}
        width={cabinL * 0.6}
        height="0.9"
        fill={profile.glass}
        opacity="0.8"
      />
      {/* side mirrors */}
      {[-1, 1].map((side) => (
        <rect
          key={`mirror-${side}`}
          x={cabinX + cabinL / 2 - 2.6}
          y={side * (hw + 0.8) - 0.6}
          width="1.4"
          height="1.2"
          rx="0.4"
          fill="#2b3946"
        />
      ))}
      {/* bumpers */}
      <rect x={hl - 0.8} y={-hw + 0.6} width="1.2" height={W - 1.2} rx="0.4" fill="#5b6770" />
      <rect x={-hl - 0.2} y={-hw + 0.6} width="1.2" height={W - 1.2} rx="0.4" fill="#5b6770" />
      {/* lamps */}
      <g className="headlights">
        <circle cx={hl - 0.7} cy={-hw * 0.55} r={night ? 1.3 : 0.95} fill="#fff3c4" opacity={night ? 1 : 0.85} />
        <circle cx={hl - 0.7} cy={hw * 0.55} r={night ? 1.3 : 0.95} fill="#fff3c4" opacity={night ? 1 : 0.85} />
      </g>
      <rect x={-hl - 0.4} y={-hw * 0.75} width="1.3" height="1.5" fill={stopped ? '#ff2f2f' : '#c84444'} />
      <rect x={-hl - 0.4} y={hw * 0.75 - 1.5} width="1.3" height="1.5" fill={stopped ? '#ff2f2f' : '#c84444'} />
      {turning && (
        <g className="turn-signal">
          <rect x={hl - 2.4} y={-hw - 0.9} width="2" height="1" fill="#f2a65a" />
          <rect x={hl - 2.4} y={hw - 0.1} width="2" height="1" fill="#f2a65a" />
        </g>
      )}
      {stopped && <rect x={-hl - 0.4} y={-hw + 0.8} width="1.1" height={W - 1.6} fill="#ff5d5d" opacity="0.9" />}

      {/* variant identifying features */}
      {variant === 'ambulance' && (
        <g>
          <path d={`M ${cabinX - 2.2} ${0} h 4.4 M ${cabinX} ${-2.2} v 4.4`} stroke="#e24545" strokeWidth="1.4" />
          <rect x={-hl + 1.6} y={-hw + 1} width={L * 0.34} height="1.1" fill="#e24545" />
        </g>
      )}
      {variant === 'fire' && (
        <g stroke="#f4d9a0" strokeWidth="1.1" fill="none">
          <rect x={cabinX - cabinL * 0.7} y={-hw * 0.5} width={cabinL * 1.1} height="1.6" rx="0.5" />
          <line x1={cabinX - cabinL * 0.6} y1={-hw * 0.5 + 0.8} x2={cabinX + cabinL * 0.45} y2={-hw * 0.5 + 0.8} />
        </g>
      )}
      {variant === 'police' && (
        <g>
          <rect x={cabinX - cabinL * 0.5} y={-hw * 0.45} width={cabinL} height="1.8" rx="0.5" fill="#2f5e9c" />
          <text x={cabinX} y={0.8} textAnchor="middle" fontSize="2.6" fill="#1c355c" fontWeight="800">POLICE</text>
        </g>
      )}
      {variant === 'taxi' && (
        <rect x={cabinX - 2.2} y={-1.6} width="4.4" height="3.2" rx="0.6" fill="#fff0b0" stroke="#8a6b1f" strokeWidth="0.4" />
      )}
      {variant === 'bus' && (
        <g>
          {[-1, 1].map((side) => (
            <g key={`bus-windows-${side}`}>
              {[-0.34, -0.12, 0.1, 0.32].map((fraction) => (
                <rect
                  key={fraction}
                  x={fraction * L}
                  y={side * (hw - 1.1) - 0.5}
                  width={L * 0.16}
                  height="1"
                  fill={profile.glass}
                  opacity="0.9"
                />
              ))}
            </g>
          ))}
        </g>
      )}
      {variant === 'utility' && (
        <g>
          <rect x={-hl + 1.5} y={-hw + 1.2} width={L * 0.36} height={W - 2.4} rx="0.8" fill="#b57c35" stroke="#7c5524" strokeWidth="0.4" />
          <path d={`M ${-hl + 3} ${0} l -3 -3 M ${-hl + 3} ${0} l -3 3`} stroke="#f5d19b" strokeWidth="1" />
        </g>
      )}
      {variant === 'tanker' && (
        <ellipse cx={-L * 0.14} cy={0} rx={L * 0.28} ry={hw - 1} fill="#9fd0e0" stroke="#568fa5" strokeWidth="0.5" />
      )}
      {variant === 'garbage' && (
        <rect x={-hl + 1} y={-hw + 1} width={L * 0.42} height={W - 2} rx="1" fill="#547a58" stroke="#38543d" strokeWidth="0.5" />
      )}
      {variant === 'cargo' && (
        <g stroke="#6f7d86" strokeWidth="0.5">
          {[-0.38, -0.2, -0.02, 0.16].map((fraction) => (
            <line key={fraction} x1={fraction * L} y1={-hw + 1.5} x2={fraction * L} y2={hw - 1.5} />
          ))}
        </g>
      )}

      {(emergency || profile.emergency) && (
        <g className="emergency-lights">
          <rect x={cabinX - 3} y={-hw - 0.7} width="3" height="1.5" rx="0.4" fill="#ff4d4d" className="emergency-light emergency-light--a" />
          <rect x={cabinX - 3} y={hw - 0.8} width="3" height="1.5" rx="0.4" fill="#4d7dff" className="emergency-light emergency-light--b" />
        </g>
      )}
    </g>
  );
};
