// The starting questions for a new log, and record ids.

export const DEFAULT_CONFIG = {
  questions: [
    {
      id: "stood_out",
      label: "What stood out?",
      type: "chips",
      options: ["too bitter", "too sweet", "too heavy", "watery", "great aroma", "refreshing", "complex", "boring", "cheap"],
    },
    { id: "note", label: "Note", type: "text" },
    { id: "first_had", label: "When did you first have it?", type: "year" },
  ],
};

// Mood tab: the opening question never depends on anything the person hasn't
// told the app yet, so it's fixed rather than costing a model call to produce.
// Mood asks which drink before anything else; also fixed, also free.
export const MOOD_DRINK_QUESTION = { text: "Beer or wine?", options: ["Beer", "Wine", "Either"] };
export const MOOD_FIRST_QUESTION = { text: "How's your energy right now?", options: ["Wired", "Chill", "Sleepy", "Celebrating"] };

export function newBeerId(now = new Date(), prefix = "b") {
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).slice(2, 6).padEnd(4, "0");
  return `${prefix}_${ymd}_${rand}`;
}
