# Paisa development checks

- Public commits, source, documentation, screenshots and release assets must use fictional examples. Never include personal names, account details, real messages, financial exports, device identifiers, private deployment URLs or credentials.
- Review the staged diff and use neutral commit messages. Use the local project author `Paisa Maintainers <paisa-maintainers@example.invalid>` for assistant-authored commits. Run `npm run check:public` before committing.
- Run `npm test` for application changes. When an approved private corpus is available, validate capture or accounting changes with `npm run test:real -- --required`. Keep the corpus, source data, labels, and local outputs outside the repository.
- Never regenerate independent expected labels from current parser output. Keep test failures free of raw messages.
- `PreviousSmsParser` is frozen for fingerprint compatibility. Bump the current parser revision for changes requiring a conservative rescan. Revise only untouched pending captures and preserve notes, user edits and accounting links.
- Keep financial amounts in integer paise and preserve both local operation and optional, user-authorized cloud sync.
