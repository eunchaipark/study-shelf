# The words on the screens

One file for each language, named by its [language tag](https://www.w3.org/International/articles/language-tags/): `en.json`, `ja.json`, `zh-Hans.json`. A new file is a new language. Nothing else has to be changed: it appears in Settings, and it is used by itself on devices set to it.

## Adding a language

1. Copy `en.json` to a file with the tag of your language and translate what is on the right of each colon.
2. Leave out what you aren't sure of. It is shown in English until somebody adds it.
3. Run `npm run check`. It finds texts that are missing, misspelt names, and lost `{holes}`.
4. Run `npm run dev` and pick the language in Settings to see it in place.

## What to keep

- `{name}`, `{n}` and the like are filled in by the app. Put them where your language wants them.
- `<b>…</b>` is bold and `<a>…</a>` is a link. Keep both ends of them.
- A text that depends on a number has a form for each case your language has, by the names of [Intl.PluralRules](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules). `other` is always there:

  ```json
  "books": { "one": "{n} book", "other": "{n} books" }
  ```

- Labels are short: two to four words, no full stop, no exclamation mark. Buttons say what they do.

The typefaces and the breaking of lines go by the language as well: see the top of `src/styles/tokens.css` if yours needs a typeface of its own.
