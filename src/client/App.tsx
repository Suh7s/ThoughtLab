import { useEffect, useState } from 'react';
import {
  COORDINATE_CONVENTION,
  DEFAULT_PROJECTILE_CONFIG,
  SUPPORTED_EXPERIMENT_CAPABILITIES,
  type CapabilitiesResponse,
} from '../shared/index.js';

export function App() {
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [healthOk, setHealthOk] = useState<boolean | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function probeBackend() {
      try {
        const [healthRes, capRes] = await Promise.all([
          fetch('/healthz', { signal: controller.signal }),
          fetch('/api/capabilities', { signal: controller.signal }),
        ]);
        if (healthRes.ok) {
          const healthJson = (await healthRes.json()) as { status?: string };
          setHealthOk(healthJson.status === 'ok');
        } else {
          setHealthOk(false);
        }
        if (capRes.ok) {
          const capJson = (await capRes.json()) as CapabilitiesResponse;
          setCapabilities(capJson);
        }
      } catch {
        if (!controller.signal.aborted) {
          setHealthOk(false);
        }
      }
    }

    void probeBackend();
    return () => controller.abort();
  }, []);

  const experiments = capabilities?.experiments ?? SUPPORTED_EXPERIMENT_CAPABILITIES;

  return (
    <div className="workstation-shell">
      <header className="workstation-header">
        <div className="brand-group">
          <h1 className="brand-title">ThoughtLab</h1>
          <span className="brand-tagline">Don&apos;t memorize physics. Discover it.</span>
        </div>

        <div className="telemetry-badges tabular">
          <span className="badge">
            <span className={`dot ${healthOk ? 'dot-ok' : 'dot-warn'}`} />
            {healthOk === null ? 'Probing /healthz' : healthOk ? 'Engine Ready' : 'Offline'}
          </span>
          <span className="badge">
            <span className={`dot ${capabilities?.geminiConfigured ? 'dot-ok' : 'dot-warn'}`} />
            {capabilities?.geminiConfigured
              ? `Gemini (${capabilities.configuredModel})`
              : 'Gemini Key Unset'}
          </span>
          <span className="badge">Frame: +x right, +y up ({COORDINATE_CONVENTION.unitSystem})</span>
        </div>
      </header>

      <main className="workstation-main">
        <section className="stage-region" aria-label="Interactive Physics Stage">
          <div className="stage-viewport-frame">
            <div className="vector-legend tabular">
              <span className="legend-item">
                <span className="swatch" style={{ background: 'var(--vec-velocity)' }} />
                Velocity v (m/s)
              </span>
              <span className="legend-item">
                <span className="swatch" style={{ background: 'var(--vec-acceleration)' }} />
                Acceleration a (m/s^2)
              </span>
              <span className="legend-item">
                <span className="swatch" style={{ background: 'var(--vec-force)' }} />
                Net Force F (N)
              </span>
              <span className="legend-item">
                <span className="swatch" style={{ background: 'var(--vec-gravity)' }} />
                Gravity F_g (N)
              </span>
            </div>

            <div>
              <p style={{ margin: '0 0 0.35rem 0', fontSize: '0.95rem', fontWeight: 500 }}>
                {DEFAULT_PROJECTILE_CONFIG.title}
              </p>
              <p
                className="tabular"
                style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}
              >
                Scaffold active — v0 = {DEFAULT_PROJECTILE_CONFIG.params.objects[0]?.launchSpeedMpS}{' '}
                m/s, theta = {DEFAULT_PROJECTILE_CONFIG.params.objects[0]?.launchAngleDeg} deg, m ={' '}
                {DEFAULT_PROJECTILE_CONFIG.params.objects[0]?.massKg} kg, g ={' '}
                {DEFAULT_PROJECTILE_CONFIG.params.gravityMpS2} m/s^2
              </p>
            </div>
          </div>
        </section>

        <aside className="inspector-region" aria-label="Experiment Capabilities & Parameters">
          <div className="panel-section">
            <h2 className="panel-heading">Supported Experiment Families</h2>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.6 }}>
              {experiments.map((exp) => (
                <li key={exp.id}>
                  <strong>{exp.title}</strong>{' '}
                  <span className="tabular" style={{ color: 'var(--text-muted)' }}>
                    [{exp.tier} · {exp.status}]
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="panel-section">
            <h2 className="panel-heading">Scientific Integrity Guarantees</h2>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Deterministic SI physics engine drives trajectories, vectors, equations, and
              authoritative server recomputation. Conceptual questions outside implemented models
              are answered transparently without fabricated simulations.
            </p>
          </div>
        </aside>
      </main>

      <footer className="composer-dock">
        <span>
          Question Composer &amp; Push-to-Talk Multimodal Tutor Dock — Ready for Phase 1 swarm
          integration
        </span>
        <span className="tabular">y_ground = 0 m</span>
      </footer>
    </div>
  );
}
