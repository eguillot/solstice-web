# Security

Solstice Web is a static site: the simulation runs in the browser, and no
server receives projects or results (see the
[user guide](docs/USER_GUIDE.md#privacy-what-leaves-the-browser)). It still
handles untrusted input: **share links** and **project zips** received from
others, imported files, and a **service worker** that adds the
cross-origin isolation headers.

## Supported versions

Only the deployed site, built from `main`, receives fixes.

## Reporting a problem

Report a vulnerability privately with GitHub's *Report a vulnerability*
button (tab *Security* of the repository). If it is not available, open an
issue that only asks for a private contact, without the details.

Please include the version shown in the top bar (`solstice-web 0.2.0+…
(commit)`), the browser, and the steps or the file (link, zip) that shows
the problem.

## Scope

- In scope: this repository: the web app (`web/`), the build of the
  WebAssembly module (`wasm/`), the CI workflows. For example a share link
  or a zip that writes outside the project, runs script in the page, or
  exhausts the tab's memory past the documented limits.
- Out of scope: Solstice itself and its libraries (report them to
  [|Méso|Star>](https://www.meso-star.com/solstice/solstice.html)), unless
  the problem comes from how this repository builds or calls them; and the
  hosting of the site.

The checks in place are described in `docs/ARCHITECTURE.md` (share links,
zips, file paths) and their tests in `web/tests/`.
