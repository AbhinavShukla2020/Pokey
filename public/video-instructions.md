# Video Background Setup

If the video isn't loading, you can download and host it locally:

1. Download a poker/card playing video from:
   - Pexels: https://www.pexels.com/video/person-playing-poker-game-6962279/
   - Or search for "poker cards" on Pexels/Pixabay

2. Save the video as `poker-background.mp4` in the `/public/videos/` folder

3. Update `components/landing/MysteriousBackground.tsx` to use:
   ```tsx
   <source src="/videos/poker-background.mp4" type="video/mp4" />
   ```

Alternatively, the CSS fallback with animated cards will display automatically if the video fails to load.



