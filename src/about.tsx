import { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { Film, ArrowUpRight } from 'lucide-react';

const SKILLS_AND_EXPERTISE = [
  {
    index: '01',
    discipline: 'Directing',
    summary:
      'Actor blocking, tonal cohesion, and visual pacing from table read through final picture lock, anchored in character-first tension.',
    focus: 'Narrative Shorts · Experimental Essays · Performance Direction',
  },
  {
    index: '02',
    discipline: 'Cinematography',
    summary:
      'Naturalistic and low-key lighting setups, deliberate handheld framing, and motivated camera movement tailored to compact independent crews.',
    focus: 'Digital Cinema · Frame Composition · Available-Light Exposure',
  },
  {
    index: '03',
    discipline: 'Film Editing',
    summary:
      'Rhythmic assembly, elliptical time jumps, and tension-driven cut points that reshape narrative perspective in the edit suite.',
    focus: 'Assembly & Pacing · Color Look Development · Delivery Mastering',
  },
  {
    index: '04',
    discipline: 'Scriptwriting',
    summary:
      'Concise, subtext-driven screenplays built around psychological memory, confined locations, and sparse, natural dialogue.',
    focus: 'Short Screenplays · Scene Treatments · Visual Beat Sheets',
  },
  {
    index: '05',
    discipline: 'Storyboarding & Pre-Vis',
    summary:
      'Frame-by-frame shot lists, overhead blocking diagrams, and pre-production visual lookbooks that align cast and crew on set.',
    focus: 'Shot Architecture · Visual Continuity · Production Prep',
  },
  {
    index: '06',
    discipline: 'Sound & Atmosphere',
    summary:
      'Layered ambient soundscapes, diegetic audio cues, and silence as a structural instrument for emotional resonance.',
    focus: 'Sound Spotting · Foley Textures · Subtext Through Audio',
  },
];

const PRODUCTION_METRICS = [
  { label: 'Selected Short Films', value: '04' },
  { label: 'Primary Formats', value: 'Digital & 4K' },
  { label: 'Core Practice', value: 'Write / Direct / Cut' },
  { label: 'Availability', value: '2026 Productions' },
];

export default function About() {
  const [imgError, setImgError] = useState(false);

  return (
    <>
      <Helmet>
        <title>Hussain Ahmad | About</title>
        <meta
          name="description"
          content="Biography, filmmaking approach, and directing, cinematography, editing, and scriptwriting expertise of Hussain Ahmad."
        />
      </Helmet>

      <article className="py-12 md:py-16 max-w-6xl">
        {/* Split Hero Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch pb-14 border-b border-ink-faint">
          <div className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-4">
                About / Filmmaker
              </span>
              <h2 className="font-display text-[clamp(2.25rem,5vw,4.5rem)] leading-[0.9] tracking-[-0.04em] uppercase mb-6 text-balance">
                Hussain Ahmad
              </h2>
              <div className="space-y-5 text-[1rem] md:text-[1.0625rem] text-ink-dim leading-[1.7] max-w-[65ch]">
                <p className="text-ink/90">
                  Hussain Ahmad is an independent writer, director, and editor whose short films examine memory, quiet psychological fracture, and the spaces between what characters say and what lingers after the cut.
                </p>
                <p>
                  Working across small-footprint narrative productions, he approaches filmmaking as an integrated craft—building each piece from early screenplay drafts and hand-drawn storyboards through principal photography, rhythmic assembly, and sound design.
                </p>
                <p>
                  His recent work, including <span className="text-ink">CROOKED_PLACES!</span>, <span className="text-ink">THE LAST RESORT</span>, and <span className="text-ink">BLINDED!</span>, pairs tactile low-light cinematography with restrained performances and structural precision.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-8">
              <Link
                to="/"
                className="inline-flex items-center gap-2 min-h-[44px] font-mono bg-ink text-bg border border-ink px-6 py-3 text-xs uppercase tracking-[0.12em] hover:bg-accent hover:border-accent hover:text-ink transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                <span>View Selected Works</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
              <Link
                to="/contact"
                className="inline-flex items-center gap-2 min-h-[44px] font-mono text-ink border border-ink-faint px-6 py-3 text-xs uppercase tracking-[0.12em] hover:border-ink transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                <span>Directing Inquiries</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 flex">
            <figure className="w-full min-h-[380px] lg:h-full bg-[#151518] border border-ink-faint relative overflow-hidden flex flex-col">
              {!imgError ? (
                <img
                  src="/assets/aistudio/pic_to_use_everytime_30e5454a.jpeg"
                  alt="Portrait of filmmaker Hussain Ahmad"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover object-center flex-1 transition-transform duration-500 ease-out hover:scale-[1.02]"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-gradient-to-b from-[#1a1a1f] to-[#111114]">
                  <Film size={32} className="text-ink-dim mb-3" aria-hidden="true" />
                  <p className="font-mono text-xs uppercase tracking-[0.15em] text-ink">Hussain Ahmad</p>
                  <p className="font-mono text-[0.7rem] text-ink-dim mt-1">Writer & Director</p>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
              <figcaption className="relative z-10 px-4 py-3 border-t border-ink-faint bg-[#151518] flex items-center justify-between gap-4 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim">
                <span>Hussain Ahmad</span>
                <span aria-hidden="true">·</span>
                <span>Writer & Director</span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Production Summary Row */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-6 py-10 border-b border-ink-faint">
          {PRODUCTION_METRICS.map((item) => (
            <div key={item.label} className="flex flex-col gap-1.5">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
                {item.label}
              </span>
              <span className="font-display text-lg md:text-xl tracking-tight text-ink tabular-nums">
                {item.value}
              </span>
            </div>
          ))}
        </section>

        {/* Skills & Expertise Section */}
        <section className="pt-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3">
                Capabilities
              </span>
              <h3 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-balance">
                Skills & Filmmaking Expertise
              </h3>
            </div>
            <p className="font-mono text-xs text-ink-dim max-w-sm leading-relaxed">
              End-to-end narrative production from screenplay development through final cut.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {SKILLS_AND_EXPERTISE.map((skill) => (
              <div
                key={skill.index}
                className="bg-[#151518] border border-ink-faint p-6 flex flex-col justify-between gap-6 transition-colors duration-200 hover:border-ink/30"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-3 mb-4 pb-3 border-b border-ink-faint">
                    <h4 className="font-display text-lg uppercase tracking-tight text-ink">
                      {skill.index}. {skill.discipline}
                    </h4>
                  </div>
                  <p className="text-sm text-ink-dim leading-relaxed">
                    {skill.summary}
                  </p>
                </div>

                <p className="font-mono text-[0.68rem] text-ink/75 tracking-wide leading-relaxed pt-2 border-t border-ink-faint/60">
                  {skill.focus}
                </p>
              </div>
            ))}
          </div>
        </section>
      </article>
    </>
  );
}
