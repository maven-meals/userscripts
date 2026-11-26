# Maven Meals userscripts

Maven Meals owns these Tampermonkey userscripts. The kitchen tablets and
staff browsers run them.

| Script | Site | Install |
| ------ | ---- | ------- |
| `galley-ingredient-promote.user.js` | app.galleysolutions.com | [Install](https://raw.githubusercontent.com/maven-meals/userscripts/main/galley-ingredient-promote.user.js) |
| `lish-sync-trigger.user.js` | www.lishfood.com, app.galleysolutions.com | [Install](https://raw.githubusercontent.com/maven-meals/userscripts/main/lish-sync-trigger.user.js) |

## Install

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Click the Install link for the script.
3. On the Tampermonkey page, click **Install**.
4. On the first click of the script's button, paste the API key.

Tampermonkey keeps the API key in browser storage. No script in this
repository holds a key.

## Updates

Each script sets `@updateURL` to its raw URL on `main`. Tampermonkey checks
that URL and installs a script with a higher `@version`.

The source of truth is `tampermonkey/` in
[maven-meals/MavenDev](https://github.com/maven-meals/MavenDev). To ship a
change:

1. Bump `@version` in the MavenDev copy and merge it.
2. Copy the file to this repository and merge it to `main`.
