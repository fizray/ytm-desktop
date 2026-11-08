# UI/UX reference decisions

Selected patterns, not copied source or product assets:

- [Harmony Music](https://github.com/anandnet/Harmony-Music): independent music UI, collection browsing and straightforward playback navigation.
- [Moosync](https://github.com/Moosync/Moosync): custom desktop library/player organization. References describe visual direction, not a claim that all integrations can be reused.
- Pear Desktop excluded by user; already used and considered a YouTube Music container. th-ch/Pear are not two independent reference directions.

UI framework: Mantine, selected for accessible React controls, menus, modals, sliders, tabs, theme and notifications without hand-building a component kit.

## Direction contract

THESIS: Music browsing and queue manipulation remain visible during work; the app renders its own interface rather than a service page.

OWN-WORLD: Neutral charcoal listening workspace, muted separators, white main text, a restrained warm red for playback/selection, Segoe UI/system typography and consistent Lucide line icons. Use compact music rows, square real cover art and Mantine controls.

STORY: Connect Google, browse actual service data, choose music, inspect queue, control playback. Unavailable account data is an honest connection state, not fabricated recommendations.

FIRST VIEWPORT: 208px navigation left; search/header above flexible center; 304px optional queue right; persistent player below. Disconnected Home has one clear Connect Google action and public discovery where available.

FORM: User-approved familiar desktop composition. seed: none (user specified layout and immediate implementation).

FINISH: Build and inspect desktop-sized and narrow renders; document states and limitations. Independent reviewer remains deferred under user AGENTS.md until explicit confirmation.
