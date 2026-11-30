# BIG Voice — Speech-to-Schema prototype

Voice → Speech-to-Text → Language Understanding → Schema → Validation → Ledger → Replies

## Run
```
cd big-voice
npm test          # 36 checks: number normalizer + the dialogue flows
npm start         # serves http://localhost:8080  (needs python3; any static server works)
```
Open in Chrome. The mic needs localhost or HTTPS. No mic? Use the type box or Simulate & debug panel; the pipeline is identical.

## Files
- `numbers.js`   rule-based spoken-number normalizer (English, Hindi, Marathi, Bengali, Tamil, Telugu, Kannada — Roman script)
- `lexicon.js`   shop menu, staff, alias list (accent/dialect tolerance), word lists
- `parser.js`    transcript → draft schema (rule-based, works offline)
- `validate.js`  all money arithmetic and checks (never the LLM)
- `engine.js`    dialogue: confirm / ask for gaps / corrections / owner queries
- `ledger.js`    local "Business Brain" (localStorage; swap for IndexedDB or a server)
- `i18n.js`      replies — Hindi (Hinglish) and English
- `stt.js`       swappable STT adapter (browser Web Speech API by default)
- `app.js`, `index.html`, `style.css`   mobile-first UI

## Behaviour guarantees (tested)
- Nothing is saved without a spoken or tapped confirmation.
- A missing payment mode or price is asked for, never defaulted or guessed.
- A spoken total that disagrees with the lines is asked about, not silently picked.
- An inaudible amount (`…` / `[noise]`) is re-asked.
- New services are added to the menu with the price the owner confirmed.

## Known gaps (next steps)
1. **Native-script transcripts.** Chrome returns Devanagari/Tamil/Telugu/Kannada script when the speech language is hi/ta/te/kn. The parser only reads Roman script today. Easiest path: keep the STT language on English (India), or add a transliteration step or an LLM parse.
2. **Tamil, Telugu, Kannada replies** fall back to English. They need phrases reviewed by native speakers (see `i18n.js`).
3. **Language Understanding is rules, not an LLM.** `parseUtterance()` is the single place to swap in a structured-output LLM call. Keep `numbers.js` before it and `validate.js` after it.
4. **STT confidence** is only as good as the engine reports it; the browser API often returns none. The read-back is the real safety net.
5. **Noise suppression** can't be forced through the Web Speech API (see note in `stt.js`).
6. Prices spoken for qty > 1 are treated as the **line** total ("do threading sau" = 2 for ₹100).
7. Demo data only: sample staff and menu in `lexicon.js`.
