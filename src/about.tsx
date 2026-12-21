import { useState, useMemo, useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { Film, ArrowUpRight, Printer, Copy, Check, Award, Scissors, Download } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { projects as baselineProjects, type project } from './data/projects';
import type { BtsPhotoItem } from './data/bts-gallery';
import BtsGallery from './components/bts-gallery';
import FestivalWorldMap from './components/festival-world-map';
import PressKitPrintPreview from './components/press-kit-print-preview';
import { downloadPrintablePressKit } from './utils/press-kit';

const PORTRAIT_URL = '/assets/aistudio/pic_to_use_everytime_30e5454a.jpeg';

const SHORT_PRESS_BIO =
  'Hussain Ahmad is an independent writer, director, and editor crafting psychological short films built around memory, quiet tension, and tactile low-light cinematography.';

const FULL_PRESS_BIO_PARAGRAPHS = [
  'Hussain Ahmad is an independent writer, director, and editor whose short films examine memory, quiet psychological fracture, and the spaces between what characters say and what lingers after the cut.',
  'Working across small-footprint narrative productions, he approaches filmmaking as an integrated craft—building each piece from early screenplay drafts and hand-drawn storyboards through principal photography, rhythmic assembly, and sound design.',
  'His recent work, including CROOKED_PLACES!, THE LAST RESORT, and BLINDED!, pairs tactile low-light cinematography with restrained performances and structural precision.',
];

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

const PRODUCTION_KIT = [
  {
    category: 'Camera & Capture',
    primary: 'Compact Digital Cinema & Sony Cyber-shot Series',
    details: '4K & HD acquisition · 24fps narrative pacing · 16:9 & 2.39:1 framing',
  },
  {
    category: 'Optics & Support',
    primary: 'Prime & Compact Zoom Coverage · Handheld Rig',
    details: 'Available-light interiors · Controlled shallow depth · Lightweight tripod',
  },
  {
    category: 'Sound Capture',
    primary: 'Location Field Recording & Directional Mic',
    details: 'Clean dialogue capture · Room tone & ambient beds · Diegetic foley layers',
  },
  {
    category: 'Lighting Approach',
    primary: 'Practicals, Negative Fill & Diffused Key',
    details: 'Low-key contrast · Natural dusk exteriors · Compact bi-color fill',
  },
  {
    category: 'Post-Production',
    primary: 'Offline / Online Edit, Grade & Stereo Master',
    details: 'Non-linear editing · Film emulation grain · Web & festival DCP delivery',
  },
  {
    category: 'Pre-Production',
    primary: 'Annotated Screenplays & Frame Storyboards',
    details: 'Overhead blocking plans · Shot lists · Substack production notes',
  },
];

export default function About() {
  const [imgError, setImgError] = useState(false);
  const [bioCopied, setBioCopied] = useState(false);
  const [pressKitState, setPressKitState] = useState<'idle' | 'packaging' | 'downloaded'>('idle');
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [btsPhotos, setBtsPhotos] = useState<BtsPhotoItem[]>([]);
  const [dbProjects, setDbProjects] = useState<project[] | null>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'projects'),
      where('published', '==', true),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const loaded: project[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<project, 'id'>),
        }));
        loaded.sort(
          (a, b) =>
            b.year - a.year ||
            new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()
        );
        setDbProjects(loaded);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'projects');
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'btsPhotos'),
      where('year', '>=', 1990),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const next: BtsPhotoItem[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const title = String(data.title || '');
          const year = Number(data.year) || new Date().getFullYear();
          return {
            id: docSnap.id,
            src: String(data.src || ''),
            title,
            caption: typeof data.caption === 'string' ? data.caption : '',
            phase: String(data.phase || 'Principal Photography'),
            year,
            filmRef: String(data.filmRef || ''),
            downloadName:
              typeof data.downloadName === 'string' && data.downloadName.trim()
                ? data.downloadName
                : `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60) || 'bts-still'}-${year}.jpg`,
          };
        });
        next.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
        setBtsPhotos(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'btsPhotos');
      }
    );
    return () => unsub();
  }, []);

  const allProjects = useMemo(
    () => (dbProjects && dbProjects.length > 0 ? dbProjects : baselineProjects),
    [dbProjects]
  );

  const selectedWorksCount = String(allProjects.length).padStart(2, '0');

  const productionMetrics = useMemo(
    () => [
      { label: 'Selected Short Films', value: selectedWorksCount },
      { label: 'Primary Formats', value: 'Digital & 4K' },
      { label: 'Core Practice', value: 'Write / Direct / Cut' },
      { label: 'Availability', value: '2026 Productions' },
    ],
    [selectedWorksCount]
  );

  const festivalEntries = useMemo(() => {
    const rows: Array<{
      selection: string;
      filmTitle: string;
      year: number;
      format: string;
      isDirectorsCut: boolean;
    }> = [];
    for (const item of allProjects) {
      const shortTitle = item.title.split('|')[0].trim();
      for (const selection of item.selections || []) {
        rows.push({
          selection,
          filmTitle: shortTitle,
          year: item.year,
          format: item.aspectRatio || item.filmFormat || 'Digital',
          isDirectorsCut: Boolean(item.isDirectorsCut),
        });
      }
    }
    return rows;
  }, [allProjects]);

  const handleCopyBio = async () => {
    try {
      await navigator.clipboard.writeText(SHORT_PRESS_BIO);
      setBioCopied(true);
      window.setTimeout(() => setBioCopied(false), 2400);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handlePrintPressKit = () => {
    setPrintPreviewOpen(true);
  };

  const handleDownloadPressKit = async () => {
    if (pressKitState === 'packaging') return;
    setPressKitState('packaging');
    try {
      await downloadPrintablePressKit({
        name: 'Hussain Ahmad',
        role: 'Writer · Director · Editor',
        email: 'maniacsaction2018@gmail.com',
        youtubeUrl: 'https://www.youtube.com/@HussainwithaCyber-shot/featured',
        substackUrl: 'https://substack.com/@hussainwithacybershot',
        letterboxdUrl: 'https://letterboxd.com/hussainrates5_5/',
        instagramUrl: 'https://www.instagram.com/hussainwithacybershot',
        shortBio: SHORT_PRESS_BIO,
        fullBioParagraphs: FULL_PRESS_BIO_PARAGRAPHS,
        portraitUrl: PORTRAIT_URL,
        metrics: productionMetrics,
        laurels: festivalEntries,
        filmography: allProjects,
        gear: PRODUCTION_KIT,
        skills: SKILLS_AND_EXPERTISE,
        btsPhotos,
      });
      setPressKitState('downloaded');
      window.setTimeout(() => setPressKitState('idle'), 2800);
    } catch {
      setPressKitState('idle');
    }
  };

  return (
    <>
      <Helmet>
        <title>Hussain Ahmad – About, Bio &amp; Festival Press Kit</title>
        <meta
          name="description"
          content="Read the directing biography, festival screenings, production gear list, behind-the-scenes gallery, and printable press kit for Hussain Ahmad."
        />
        <link
          rel="canonical"
          href={typeof window !== 'undefined' ? `${window.location.origin}/about` : '/about'}
        />
        <meta property="og:type" content="profile" />
        <meta property="og:title" content="Hussain Ahmad – About, Bio & Festival Press Kit" />
        <meta
          property="og:description"
          content="Directing biography, festival screenings, production gear, and downloadable press kit for independent filmmaker Hussain Ahmad."
        />
        <meta
          property="og:url"
          content={typeof window !== 'undefined' ? `${window.location.origin}/about` : '/about'}
        />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Hussain Ahmad – About, Bio & Festival Press Kit" />
        <meta
          name="twitter:description"
          content="Directing biography, festival screenings, production gear, and downloadable press kit for independent filmmaker Hussain Ahmad."
        />
        <script type="application/ld+json">
          {JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'ProfilePage',
            url: typeof window !== 'undefined' ? `${window.location.origin}/about` : '/about',
            mainEntity: {
              '@type': 'Person',
              name: 'Hussain Ahmad',
              jobTitle: 'Writer, Director & Editor',
              description: SHORT_PRESS_BIO,
            },
          })}
        </script>
      </Helmet>

      <article
        className={`py-12 md:py-16 max-w-6xl print:py-4 print:max-w-none press-kit-document ${
          printPreviewOpen ? 'print:hidden' : ''
        }`}
      >
        {/* Print-Only Press Header */}
        <header className="hidden print:flex items-end justify-between border-b-2 border-black pb-4 mb-8">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-600">
              Electronic Press Kit · One-Sheet
            </p>
            <h1 className="font-display text-4xl uppercase tracking-[-0.04em] text-black mt-1">
              Hussain Ahmad
            </h1>
          </div>
          <div className="text-right font-mono text-[10px] uppercase tracking-[0.12em] text-neutral-700 leading-relaxed">
            <div>Writer · Director · Editor</div>
            <div>maniacsaction2018@gmail.com</div>
            <div>youtube.com/@HussainwithaCyber-shot</div>
          </div>
        </header>

        {/* Split Hero Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch pb-14 border-b border-ink-faint print:grid-cols-12 print:gap-6 print:pb-6 print:border-neutral-300">
          <div className="lg:col-span-7 print:col-span-8 flex flex-col justify-between">
            <div>
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-4 print:text-neutral-600 print:mb-2">
                About / Filmmaker &amp; EPK
              </span>
              <h2 className="font-display text-[clamp(2.25rem,5vw,4.5rem)] leading-[0.9] tracking-[-0.04em] uppercase mb-6 text-balance print:hidden">
                Hussain Ahmad
              </h2>
              <div className="space-y-5 text-[1rem] md:text-[1.0625rem] text-ink-dim leading-[1.7] max-w-[65ch] print:text-neutral-800 print:text-sm print:space-y-3">
                <p className="text-ink/90 print:text-black">
                  Hussain Ahmad is an independent writer, director, and editor whose short films examine memory, quiet psychological fracture, and the spaces between what characters say and what lingers after the cut.
                </p>
                <p>
                  Working across small-footprint narrative productions, he approaches filmmaking as an integrated craft—building each piece from early screenplay drafts and hand-drawn storyboards through principal photography, rhythmic assembly, and sound design.
                </p>
                <p>
                  His recent work, including <span className="text-ink print:text-black print:font-semibold">CROOKED_PLACES!</span>, <span className="text-ink print:text-black print:font-semibold">THE LAST RESORT</span>, and <span className="text-ink print:text-black print:font-semibold">BLINDED!</span>, pairs tactile low-light cinematography with restrained performances and structural precision.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-8 print:hidden">
              <button
                type="button"
                onClick={() => void handleDownloadPressKit()}
                disabled={pressKitState === 'packaging'}
                className="inline-flex items-center gap-2 min-h-[44px] font-mono bg-ink text-bg border border-ink px-5 py-3 text-xs uppercase tracking-[0.12em] hover:bg-accent hover:border-accent hover:text-ink transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {pressKitState === 'downloaded' ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Download size={14} aria-hidden="true" />
                )}
                <span>
                  {pressKitState === 'packaging'
                    ? 'Packaging...'
                    : pressKitState === 'downloaded'
                      ? 'Press Kit Downloaded'
                      : 'Download Press Kit'}
                </span>
              </button>
              <button
                type="button"
                onClick={handlePrintPressKit}
                className="inline-flex items-center gap-2 min-h-[44px] font-mono text-ink border border-ink-faint px-5 py-3 text-xs uppercase tracking-[0.12em] hover:border-ink transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer size={14} aria-hidden="true" />
                <span>Print View</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyBio()}
                className="inline-flex items-center gap-2 min-h-[44px] font-mono text-ink-dim border border-ink-faint px-5 py-3 text-xs uppercase tracking-[0.12em] hover:text-ink hover:border-ink transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {bioCopied ? <Check size={14} className="text-accent" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{bioCopied ? 'Bio Copied' : 'Copy Short Bio'}</span>
              </button>
              <Link
                to="/"
                className="inline-flex items-center gap-2 min-h-[44px] font-mono text-ink-dim border border-ink-faint px-5 py-3 text-xs uppercase tracking-[0.12em] hover:text-ink hover:border-ink transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                <span>Selected Works</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 print:col-span-4 flex">
            <figure className="w-full min-h-[380px] print:min-h-0 lg:h-full bg-[#151518] border border-ink-faint print:bg-white print:border-neutral-300 relative overflow-hidden flex flex-col">
              {!imgError ? (
                <img
                  src="/assets/aistudio/pic_to_use_everytime_30e5454a.jpeg"
                  alt="Portrait of filmmaker Hussain Ahmad"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover object-center flex-1 transition-transform duration-500 ease-out hover:scale-[1.02] print:max-h-[260px]"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-gradient-to-b from-[#1a1a1f] to-[#111114] print:bg-neutral-100">
                  <Film size={32} className="text-ink-dim mb-3 print:text-neutral-500" aria-hidden="true" />
                  <p className="font-mono text-xs uppercase tracking-[0.15em] text-ink print:text-black">Hussain Ahmad</p>
                  <p className="font-mono text-[0.7rem] text-ink-dim mt-1 print:text-neutral-600">Writer &amp; Director</p>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/35 to-transparent print:hidden" />
              <figcaption className="relative z-10 px-4 py-3 border-t border-ink-faint bg-[#151518] print:bg-white print:border-neutral-300 print:text-neutral-700 flex items-center justify-between gap-4 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim">
                <span>Hussain Ahmad</span>
                <span aria-hidden="true">·</span>
                <span>Writer &amp; Director</span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Production Summary Row */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-6 py-10 border-b border-ink-faint print:py-5 print:border-neutral-300">
          {productionMetrics.map((item) => (
            <div key={item.label} className="flex flex-col gap-1.5">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim print:text-neutral-600">
                {item.label}
              </span>
              <span className="font-display text-lg md:text-xl tracking-tight text-ink tabular-nums print:text-black">
                {item.value}
              </span>
            </div>
          ))}
        </section>

        {/* Selected Screenings, Releases & Laurels */}
        <section id="press-kit" className="py-14 border-b border-ink-faint print:py-6 print:border-neutral-300 print:break-inside-avoid">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 print:mb-4">
            <div>
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3 print:text-neutral-600 print:mb-1">
                Press Kit &amp; Recognition
              </span>
              <h3 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-balance print:text-2xl print:text-black">
                Selections, Releases &amp; Laurels
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3 print:hidden">
              <p className="font-mono text-xs text-ink-dim max-w-sm leading-relaxed">
                Verified showcases, essays, and featured editions from the film archive.
              </p>
              <button
                type="button"
                onClick={() => void handleDownloadPressKit()}
                disabled={pressKitState === 'packaging'}
                className="inline-flex items-center gap-2 min-h-[38px] px-4 py-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] bg-[#151518] border border-accent/60 text-accent hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {pressKitState === 'downloaded' ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Download size={12} aria-hidden="true" />
                )}
                <span>
                  {pressKitState === 'packaging'
                    ? 'Packaging...'
                    : pressKitState === 'downloaded'
                      ? 'Downloaded'
                      : 'Download Press Kit'}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-3 print:gap-3">
            {festivalEntries.map((entry, idx) => (
              <div
                key={`${entry.filmTitle}-${entry.selection}-${idx}`}
                className="bg-[#151518] border border-ink-faint p-5 flex flex-col justify-between gap-4 print:bg-white print:border-neutral-300 print:p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim print:text-neutral-600">
                    <Award size={13} className="text-accent shrink-0 print:text-black" aria-hidden="true" />
                    <span className="tabular-nums">{entry.year}</span>
                  </div>
                  {entry.isDirectorsCut && (
                    <span className="inline-flex items-center gap-1 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-accent print:text-black">
                      <Scissors size={10} aria-hidden="true" />
                      <span>Director&apos;s Cut</span>
                    </span>
                  )}
                </div>

                <div>
                  <p className="font-display text-base uppercase tracking-tight text-ink print:text-black print:text-sm">
                    {entry.selection}
                  </p>
                  <p className="font-mono text-[0.68rem] text-ink-dim mt-1.5 print:text-neutral-600">
                    {entry.filmTitle} · {entry.format}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Short One-Sheet Press Bio Box */}
          <div className="mt-6 bg-[#121215] border border-ink-faint p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 print:bg-neutral-50 print:border-neutral-300 print:p-4 print:mt-4">
            <div className="min-w-0">
              <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block mb-1.5 print:text-neutral-600">
                Approved Short Press Bio (Festival Program Copy)
              </span>
              <p className="text-sm text-ink/90 leading-relaxed print:text-black print:text-xs">
                {SHORT_PRESS_BIO}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyBio()}
              className="inline-flex items-center gap-2 min-h-[38px] px-4 py-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap shrink-0 print:hidden"
            >
              {bioCopied ? <Check size={12} className="text-accent" aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              <span>{bioCopied ? 'Copied' : 'Copy Bio'}</span>
            </button>
          </div>
        </section>

        {/* Interactive Festival Screenings & World Map */}
        <FestivalWorldMap projects={allProjects} />

        {/* Behind-the-Scenes Photo Gallery */}
        <BtsGallery photos={btsPhotos} />

        {/* Camera & Production Kit */}
        <section className="py-14 border-b border-ink-faint print:py-6 print:border-neutral-300 print:break-inside-avoid">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 print:mb-4">
            <div>
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3 print:text-neutral-600 print:mb-1">
                Technical Profile
              </span>
              <h3 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-balance print:text-2xl print:text-black">
                Camera &amp; Production Kit
              </h3>
            </div>
            <p className="font-mono text-xs text-ink-dim max-w-sm leading-relaxed print:text-neutral-600">
              Lightweight, story-first technical footprint designed for nimble narrative shoots.
            </p>
          </div>

          <div className="border border-ink-faint divide-y divide-ink-faint bg-[#151518] print:bg-white print:border-neutral-300 print:divide-neutral-300">
            {PRODUCTION_KIT.map((item) => (
              <div
                key={item.category}
                className="grid grid-cols-1 md:grid-cols-[200px_1fr_1fr] gap-2 md:gap-6 px-6 py-4 items-baseline print:py-2.5 print:px-4"
              >
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent print:text-neutral-600">
                  {item.category}
                </span>
                <span className="text-sm text-ink font-medium print:text-black print:text-xs">
                  {item.primary}
                </span>
                <span className="font-mono text-[0.68rem] text-ink-dim print:text-neutral-600">
                  {item.details}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Skills & Expertise Section */}
        <section className="pt-14 print:pt-6 print:break-inside-avoid">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 print:mb-4">
            <div>
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3 print:text-neutral-600 print:mb-1">
                Capabilities
              </span>
              <h3 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-balance print:text-2xl print:text-black">
                Skills &amp; Filmmaking Expertise
              </h3>
            </div>
            <p className="font-mono text-xs text-ink-dim max-w-sm leading-relaxed print:text-neutral-600">
              End-to-end narrative production from screenplay development through final cut.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 print:grid-cols-3 print:gap-3">
            {SKILLS_AND_EXPERTISE.map((skill) => (
              <div
                key={skill.index}
                className="bg-[#151518] border border-ink-faint p-6 flex flex-col justify-between gap-6 transition-colors duration-200 hover:border-ink/30 print:bg-white print:border-neutral-300 print:p-3 print:gap-3"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-3 mb-4 pb-3 border-b border-ink-faint print:border-neutral-300 print:mb-2 print:pb-1.5">
                    <h4 className="font-display text-lg uppercase tracking-tight text-ink print:text-black print:text-sm">
                      {skill.index}. {skill.discipline}
                    </h4>
                  </div>
                  <p className="text-sm text-ink-dim leading-relaxed print:text-neutral-700 print:text-xs">
                    {skill.summary}
                  </p>
                </div>

                <p className="font-mono text-[0.68rem] text-ink/75 tracking-wide leading-relaxed pt-2 border-t border-ink-faint/60 print:border-neutral-200 print:text-neutral-600 print:text-[0.62rem]">
                  {skill.focus}
                </p>
              </div>
            ))}
          </div>
        </section>
      </article>

      <PressKitPrintPreview
        isOpen={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        onDownloadHtml={() => void handleDownloadPressKit()}
        pressKitState={pressKitState}
        name="Hussain Ahmad"
        role="Writer · Director · Editor"
        email="maniacsaction2018@gmail.com"
        portraitUrl={PORTRAIT_URL}
        shortBio={SHORT_PRESS_BIO}
        fullBioParagraphs={FULL_PRESS_BIO_PARAGRAPHS}
        metrics={productionMetrics}
        laurels={festivalEntries}
        filmography={allProjects}
        gear={PRODUCTION_KIT}
        skills={SKILLS_AND_EXPERTISE}
      />
    </>
  );
}
