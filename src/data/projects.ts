export type projectCredit = {
  role: string;
  name: string;
};

export type project = {
  id?: string;
  title: string;
  year: number;
  dateAdded: string;
  duration?: string;
  aspectRatio?: string;
  filmFormat?: string;
  featured?: boolean;
  published?: boolean;
  isDirectorsCut?: boolean;
  description: string;
  directorNote?: string;
  credits?: projectCredit[];
  selections?: string[];
  scriptpdfurl?: string;
  storyboardpdfurl?: string;
  commentaryAudioUrl?: string;
  substackurl?: string;
  youtubevideoid: string;
  source?: 'manual' | 'youtube-sync';
};

export const projects: project[] = [
  {
    id: "crooked-places",
    title: "CROOKED_PLACES! | a short film",
    year: 2026,
    dateAdded: "2026-04-12",
    duration: "11 min",
    aspectRatio: "2.39:1",
    filmFormat: "Digital 4K",
    featured: true,
    published: true,
    isDirectorsCut: true,
    description: "A man reminisces about his past; he went through a horrific accident.",
    directorNote:
      "Structured around fragmented memory and quiet ambient resonance, letting stillness carry the emotional aftermath rather than exposition.",
    credits: [
      { role: "Writer & Director", name: "Hussain Ahmad" },
      { role: "Cinematography & Edit", name: "Hussain Ahmad" },
      { role: "Format", name: "Digital 4K · 2.39:1" }
    ],
    selections: ["Director's Cut Release · 2026", "Independent Short Archive"],
    scriptpdfurl: "https://docs.google.com/document/d/1e_jaUCCeDOn0IGOjvXSusf5L8seRIPXp5JcKvpwblFk/edit?usp=sharing",
    storyboardpdfurl: "https://drive.google.com/file/d/1X5XfM5P7oYgA3V3O6v4z3Pq9P2l2r8Wf/view?usp=sharing",
    substackurl: "https://substack.com/@hussainwithacybershot",
    youtubevideoid: "nxSxkid7w6E",
    source: "manual"
  },
  {
    id: "the-last-resort",
    title: "THE LAST RESORT | a short film",
    year: 2026,
    dateAdded: "2026-03-08",
    duration: "08 min",
    aspectRatio: "16:9",
    filmFormat: "Digital HD",
    featured: false,
    published: true,
    description: "a short film made for our expository lab final project.",
    directorNote:
      "Built inside tight production constraints with motivated practical lighting and deliberate blocking to sustain tension in a single interior.",
    credits: [
      { role: "Director & Editor", name: "Hussain Ahmad" },
      { role: "Production Context", name: "Expository Lab Showcase" },
      { role: "Format", name: "Digital HD · 16:9" }
    ],
    selections: ["Expository Lab Final Selection · 2026"],
    scriptpdfurl: "https://docs.google.com/document/d/1fLwWajKWYsJCriC6QKKnqYgbBY1HaY6nL-ZkgS9RjLY/edit?usp=sharing",
    storyboardpdfurl: "https://drive.google.com/file/d/1X5XfM5P7oYgA3V3O6v4z3Pq9P2l2r8Wf/view?usp=sharing",
    substackurl: "https://substack.com/@hussainwithacybershot",
    youtubevideoid: "6rNoM7mse0k",
    source: "manual"
  },
  {
    id: "sunset-basterd",
    title: "SUNSET_BASTERD | a short film",
    year: 2026,
    dateAdded: "2026-01-24",
    duration: "06 min",
    aspectRatio: "16:9",
    filmFormat: "Digital 4K · Color",
    featured: false,
    published: true,
    description: "a depressed man, in his 20s. DREAMS BIG",
    directorNote:
      "A character study driven by dusk exteriors, handheld intimacy, and sharp rhythmic cuts between isolation and ambition.",
    credits: [
      { role: "Writer & Director", name: "Hussain Ahmad" },
      { role: "Cinematography", name: "Hussain Ahmad" },
      { role: "Format", name: "Digital 4K · Color" }
    ],
    selections: ["Substack Dispatch Feature · 2026"],
    scriptpdfurl: "https://docs.google.com/document/d/1EGgV6LgwftDs6JYWnd_KfS03mQhZ-JSBqOPx93T1glc/edit?usp=sharing",
    storyboardpdfurl: "https://drive.google.com/file/d/1X5XfM5P7oYgA3V3O6v4z3Pq9P2l2r8Wf/view?usp=sharing",
    substackurl: "https://substack.com/@hussainwithacybershot",
    youtubevideoid: "qTaEwCK8FWw",
    source: "manual"
  },
  {
    id: "blinded",
    title: "BLINDED! | a short film",
    year: 2025,
    dateAdded: "2025-11-15",
    duration: "14 min",
    aspectRatio: "16:9",
    filmFormat: "Digital HD · Narrative Short",
    featured: false,
    published: true,
    description: "two friends pick up their blinded friend who just had an optical surgery, and an event unfolds on the way back home.",
    directorNote:
      "Uses shifting subjective soundscapes and confined car framing to heighten uncertainty during the drive home.",
    credits: [
      { role: "Writer, Director & Editor", name: "Hussain Ahmad" },
      { role: "Sound Design", name: "Hussain Ahmad" },
      { role: "Format", name: "Digital HD · Narrative Short" }
    ],
    selections: ["2025 Archive Selection", "Featured Essay on Substack"],
    scriptpdfurl: "https://docs.google.com/document/d/1SuVZYHaHcCYND2vFso9uwJYA21z4xtd2e7xVQ5aYOY0/edit?usp=sharing",
    storyboardpdfurl: "https://drive.google.com/file/d/1X5XfM5P7oYgA3V3O6v4z3Pq9P2l2r8Wf/view?usp=sharing",
    substackurl: "https://substack.com/@hussainwithacybershot",
    youtubevideoid: "4HFRqYb43tQ",
    source: "manual"
  }
];
