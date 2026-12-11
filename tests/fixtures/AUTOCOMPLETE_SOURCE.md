# Autocomplete test source

`NAIA2.0-v2.0.48-tagAssist.mjs` is the unchanged upstream file from
[DNT-LAB/NAIA2.0, tag v2.0.48](https://github.com/DNT-LAB/NAIA2.0/blob/v2.0.48/app/web/remote/js/features/tagAssist.mjs).
Git blob SHA: `0a0bbbc0691c19280a87c9820fc1ff1176f5832f`.

Original source and comments are retained for attribution. The test loads the
complete controller and applies this extension's deterministic transform in a
temporary directory. Its DOM/timer doubles simulate browser event sequences;
they do not substitute the autocomplete, selection, composition, or token logic.
