"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, Suspense, useMemo } from "react";
import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import * as THREE from "three";



// ── Great-circle transit line ─────────────────────────────────────────────────
// Rendered in LOCAL globe space so it rotates with the globe (sits on surface).
function GreatCircleOrbit({ color, normal, speed, phases, r = 6.01 }: {
  color: string;
  normal: [number, number, number];
  speed: number;
  phases: number[];
  r?: number;
}) {
  const R = r;

  // Two orthonormal basis vectors spanning the orbit plane
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { u, v } = useMemo(() => {
    const n = new THREE.Vector3(...normal).normalize();
    const arb = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const uu = new THREE.Vector3().crossVectors(n, arb).normalize();
    const vv = new THREE.Vector3().crossVectors(n, uu).normalize();
    return { u: uu, v: vv };
  }, []);

  const trainRefs = useRef<(THREE.Group | null)[]>(phases.map(() => null));
  const angles = useRef([...phases]);

  const getPos = (a: number): [number, number, number] => [
    R * (Math.cos(a) * u.x + Math.sin(a) * v.x),
    R * (Math.cos(a) * u.y + Math.sin(a) * v.y),
    R * (Math.cos(a) * u.z + Math.sin(a) * v.z),
  ];

  const getTangent = (a: number) => new THREE.Vector3(
    -Math.sin(a) * u.x + Math.cos(a) * v.x,
    -Math.sin(a) * u.y + Math.cos(a) * v.y,
    -Math.sin(a) * u.z + Math.cos(a) * v.z,
  ).normalize();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const circleObject = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const [x, y, z] = getPos((i / 128) * Math.PI * 2);
      pts.push(new THREE.Vector3(x, y, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.18 });
    return new THREE.Line(geo, mat);
  }, []);

  useFrame((_, delta) => {
    for (let i = 0; i < angles.current.length; i++) {
      angles.current[i] = (angles.current[i] ?? 0) + delta * speed;
      const a = angles.current[i]!;
      const [x, y, z] = getPos(a);

      const ref = trainRefs.current[i];
      if (ref) {
        ref.position.set(x, y, z);
        const tangent = getTangent(a);
        const outward = new THREE.Vector3(x, y, z).normalize();
        const binormal = new THREE.Vector3().crossVectors(tangent, outward).normalize();
        ref.setRotationFromMatrix(new THREE.Matrix4().makeBasis(tangent, outward, binormal));
      }

    }
  });

  // Curved train: 8 segments each positioned + rotated along the great-circle arc.
  // In local group space (X=tangent, Y=outward, Z=binormal):
  //   arc point at angle δ → (R·sin δ, R·(cos δ − 1), 0)
  //   rotated by −δ around Z so the segment body is tangent to the sphere.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const segData = useMemo(() => {
    const HALF_ARC = 0.24; // radians each side (arc length ≈ 2.9 world units)
    const N = 8;
    const segLen = (HALF_ARC * 2 * R / N) + 0.015;
    return Array.from({ length: N }, (_, si) => {
      const delta = -HALF_ARC + (si + 0.5) / N * HALF_ARC * 2;
      return { x: R * Math.sin(delta), y: R * (Math.cos(delta) - 1), rotZ: -delta, len: segLen };
    });
  }, []);

  return (
    <>
      <primitive object={circleObject} />

      {phases.map((_, i) => (
        <group key={i} ref={(el) => { trainRefs.current[i] = el; }}>
          {segData.map(({ x, y, rotZ, len }, si) => (
            <group key={si} position={[x, y, 0]} rotation={[0, 0, rotZ]}>
              {/* Body */}
              <mesh position={[0, 0.095, 0]}>
                <boxGeometry args={[len, 0.19, 0.17]} />
                <meshStandardMaterial color={color} roughness={0.35} metalness={0.3} />
              </mesh>
              {/* Roof */}
              <mesh position={[0, 0.195, 0]}>
                <boxGeometry args={[len, 0.022, 0.145]} />
                <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
              </mesh>
              {/* Windows — front */}
              <mesh position={[0, 0.115, 0.087]}>
                <boxGeometry args={[len * 0.85, 0.058, 0.001]} />
                <meshStandardMaterial color="#d0ecff" transparent opacity={0.85} roughness={0.05} metalness={0.6} />
              </mesh>
              {/* Windows — back */}
              <mesh position={[0, 0.115, -0.087]}>
                <boxGeometry args={[len * 0.85, 0.058, 0.001]} />
                <meshStandardMaterial color="#d0ecff" transparent opacity={0.85} roughness={0.05} metalness={0.6} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </>
  );
}

// ── Spinning globe ────────────────────────────────────────────────────────────
function Globe() {
  const groupRef = useRef<THREE.Group>(null);
  const R = 6;

  const [earthDayTexture, earthBumpTexture] = useLoader(
    THREE.TextureLoader,
    ["/textures/earth-day.jpg", "/textures/earth-bump.jpg"],
  ) as [THREE.Texture, THREE.Texture];

  earthDayTexture.colorSpace = THREE.SRGBColorSpace;
  earthDayTexture.anisotropy = 8;

  useFrame(({ clock }) => {
    if (groupRef.current) {
      groupRef.current.rotation.y = clock.getElapsedTime() * 0.055;
    }
  });

  return (
    <group ref={groupRef} position={[0, -7.0, 0]}>
      <mesh>
        <sphereGeometry args={[R, 96, 96]} />
        <meshStandardMaterial
          map={earthDayTexture}
          bumpMap={earthBumpTexture}
          bumpScale={0.07}
          roughness={0.72}
          metalness={0}
          color="#ffffff"
        />
      </mesh>
      {/* Transit lines are children of the globe → rotate with it → sit on surface */}
      <GreatCircleOrbit color="#d03527" normal={[0, 0, 1]}         speed={0.38} phases={[0, Math.PI * 2 / 3, Math.PI * 4 / 3]}                          r={6.01} />
      <GreatCircleOrbit color="#facc15" normal={[1, 0.3, 0]}       speed={0.55} phases={[Math.PI / 4, Math.PI, Math.PI * 7 / 4]}                         r={6.01} />
      <GreatCircleOrbit color="#3b82f6" normal={[0.4, 1, 0.6]}     speed={0.47} phases={[0, Math.PI * 2 / 3, Math.PI * 4 / 3]}                           r={6.01} />
      <GreatCircleOrbit color="#a3e635" normal={[-0.6, 0.2, 0.8]}  speed={0.63} phases={[Math.PI / 2, Math.PI * 3 / 2]}                                  r={6.01} />
      <GreatCircleOrbit color="#38bdf8" normal={[0.3, 0.8, -0.5]}  speed={0.42} phases={[Math.PI * 0.15, Math.PI * 0.82, Math.PI * 1.5]}                  r={6.01} />
    </group>
  );
}

// ── 3D scene ──────────────────────────────────────────────────────────────────
function Scene() {
  return (
    <>
      <ambientLight intensity={0.34} color="#dbe7f8" />
      <directionalLight position={[10, 4, 6]} intensity={2.9} color="#ffffff" />
      <directionalLight position={[-8, -3, -5]} intensity={0.28} color="#9fc6ff" />
      <Globe />
    </>
  );
}

// ── Landing page ──────────────────────────────────────────────────────────────
export default function LandingPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const stars = useMemo(() => {
    const u01 = (i: number, salt: number) => {
      const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    return Array.from({ length: 170 }, (_, i) => ({
      id: i,
      top: `${u01(i, 1) * 100}%`,
      left: `${u01(i, 2) * 100}%`,
      size: u01(i, 3) > 0.8 ? 2 : 1,
      opacity: 0.65 + u01(i, 4) * 0.35,
      duration: 0.9 + u01(i, 5) * 2.1,
      delay: u01(i, 6) * 2.5,
    }));
  }, []);

  useEffect(() => {
    setReady(true);
    const t = setTimeout(() => setVisible(true), 60);
    // Prefetch map page JS bundle + heavy data assets
    router.prefetch("/map");
    void Promise.allSettled([
      fetch("/Neighbourhoods - 4326.geojson"),
      fetch("/api/population"),
    ]);
    return () => clearTimeout(t);
  }, [router]);

  const fadeUp = (delay: string) => ({
    opacity: visible ? 1 : 0,
    transform: visible ? "translateY(0)" : "translateY(18px)",
    transition: `opacity 1s ease ${delay}, transform 1s ease ${delay}`,
  });

  return (
    <main className="relative min-h-screen overflow-hidden bg-black font-sans">

      {/* Space backdrop */}
      <div
        className="absolute inset-0 z-0"
        style={{
          background: "radial-gradient(circle at 18% 12%, rgba(49, 93, 184, 0.14), transparent 30%), radial-gradient(circle at 82% 24%, rgba(38, 78, 160, 0.12), transparent 34%), radial-gradient(circle at 50% 95%, rgba(20, 38, 84, 0.22), transparent 45%), #000000",
        }}
      />
      <div
        id="stars"
        className="pointer-events-none absolute inset-0 z-1"
      >
        {stars.map((star) => (
          <figure
            key={star.id}
            className="star"
            style={{
              top: star.top,
              left: star.left,
              width: `${star.size}px`,
              height: `${star.size}px`,
              opacity: star.opacity,
              animation: `twinkle ${star.duration}s ease-in-out ${star.delay}s infinite alternate`,
            }}
          />
        ))}
      </div>

      {/* 3D globe canvas — full screen, behind everything */}
      {ready && (
        <div className="absolute inset-0 z-0">
          <Canvas
            camera={{ position: [0, 0, 7], fov: 45 }}
            gl={{ antialias: true, alpha: true }}
            style={{ background: "transparent" }}
          >
            <Suspense fallback={null}>
              <Scene />
            </Suspense>
          </Canvas>
        </div>
      )}

      {/* UI layer */}
      <div className="relative z-10 flex min-h-screen flex-col">

        {/* Hero */}
        <div className="flex flex-1 flex-col items-center justify-center px-6 pb-64">

          {/* SVG filter for rounding text terminals */}
          <svg style={{ position: "absolute", width: 0, height: 0 }}>
            <defs>
              <filter id="round-text" x="-5%" y="-5%" width="110%" height="110%">
                <feMorphology operator="dilate" radius="8" result="expanded" />
                <feGaussianBlur stdDeviation="6" result="blurred" />
                <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 60 -20" result="threshold" />
                <feComposite in="SourceGraphic" in2="threshold" operator="in" />
              </filter>
            </defs>
          </svg>

          {/* Title */}
          <h1
            className="mb-3 select-none text-center leading-none text-white"
            style={{
              fontFamily: '"Iowan Old Style", "Palatino Linotype", Palatino, "URW Palladio L", serif',
              fontWeight: 500,
              fontSize: "clamp(2.5rem, 6.2vw, 5.3rem)",
              letterSpacing: "-0.015em",
              lineHeight: "1.02",
              ...fadeUp("0.2s"),
            }}
          >
            RouteIQ
          </h1>
          <p
            className="mb-6 select-none text-center font-normal text-white/85"
            style={{
              fontFamily: '"Iowan Old Style", "Palatino Linotype", Palatino, "URW Palladio L", serif',
              fontWeight: 300,
              fontSize: "clamp(0.75rem, 1.25vw, 1rem)",
              ...fadeUp("0.28s"),
            }}
          >
            Plan at scale. Visualize city data in seconds.
          </p>

          {/* CTA button — matches map's "Generate Route" style */}
          <Link
            href="/map"
            className="mt-6 flex h-12 items-center gap-2 rounded-full border px-5 text-sm font-medium shadow-sm transition-all hover:bg-gray-100"
            style={{ ...fadeUp("0.35s"), backgroundColor: "#ffffff", color: "#000000", borderColor: "#ffffff" }}
          >
            Start Mapping
            <span style={{ color: "black", fontWeight: 700 }}>→</span>
          </Link>
        </div>
      </div>

      <style jsx>{`
        .star {
          position: absolute;
          border-radius: 2px;
          background-color: #fff;
          box-shadow: 0 0 1px 1px rgba(255, 255, 255, 0.45);
          transform: translateZ(0);
          will-change: opacity;
        }

        @keyframes twinkle {
          0% {
            opacity: 0.2;
          }
          100% {
            opacity: 1;
          }
        }
      `}</style>
    </main>
  );
}
