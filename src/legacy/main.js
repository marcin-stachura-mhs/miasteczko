// Wejście wersji dla starych przeglądarek (iOS 7–9): najpierw brakujące funkcje, potem ta sama gra.
// tools/legacy.mjs tłumaczy całość na ES5 (game.legacy.js), a index.html wybiera, którą wersję wczytać.
import './install.js';
import '../main.js';
