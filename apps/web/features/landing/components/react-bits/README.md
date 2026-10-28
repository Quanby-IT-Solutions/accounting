# React Bits adaptations

These components adapt [React Bits](https://reactbits.dev/) by David Haz for the Quanby Computerized Accounting System landing page. The original license is preserved in [LICENSE.md](./LICENSE.md).

- `tilted-card.tsx` adapts [Tilted Card](https://github.com/DavidHDev/react-bits/blob/main/src/ts-default/Components/TiltedCard/TiltedCard.tsx): pointer coordinates normalized to the artwork bounds, perspective, layered 3D transforms, hover lift, and spring smoothing. This application uses the existing `framer-motion` dependency and adds keyboard control, pointer events, touch scrolling, and reduced motion support.
- `blur-text.tsx` adapts [Blur Text](https://github.com/DavidHDev/react-bits/blob/main/src/ts-default/TextAnimations/BlurText/BlurText.tsx): split text, stagger words, and use staged blur, opacity, and directional movement. Text is readable before hydration, uses a single accessible text equivalent, and respects reduced motion.

Source and license checked on October 26, 2026. These adaptations are part of the Quanby Computerized Accounting System application and are not distributed as a standalone component library.
