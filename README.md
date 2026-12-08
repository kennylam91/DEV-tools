# dev-tools

The app is deployed here: http://dev-tools-app.s3-website-ap-southeast-1.amazonaws.com/

This template should help get you started developing with Vue 3 in Vite.

## English Vocabulary

The Vocabulary page lets users look up English words through the public dictionaryapi.dev endpoint, optionally add the sentence where they encountered a word, and get an AI-generated explanation of that use in simplified English. The app sends the word, sentence, and dictionary meanings to OpenRouter using the configured `VITE_APP_API_KEY`. Learning and practice revisit the focused explanation in context, with scored tests and progress tracking. Pronunciation uses the browser's built-in speech synthesis. Saved words and progress are stored in browser localStorage and are not synced between devices.

Image explanations are not included yet; the page shows a visual-memory placeholder instead.

## Recommended IDE Setup

[VSCode](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Type Support for `.vue` Imports in TS

TypeScript cannot handle type information for `.vue` imports by default, so we replace the `tsc` CLI with `vue-tsc` for type checking. In editors, we need [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) to make the TypeScript language service aware of `.vue` types.

## Customize configuration

See [Vite Configuration Reference](https://vitejs.dev/config/).

## Prerequisites

This project requires:

- **Node.js**: Version 16
- **pnpm**: Version 8

You can install pnpm globally with:

```sh
npm install -g pnpm@8
```

## Project Setup

```sh
pnpm install
```

### Compile and Hot-Reload for Development

```sh
pnpm dev
```

### Type-Check, Compile and Minify for Production

```sh
pnpm build
```

### Lint with [ESLint](https://eslint.org/)

```sh
pnpm lint
```
