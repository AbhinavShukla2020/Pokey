'use client'

import { motion } from 'framer-motion'
import { useState, useEffect, useRef } from 'react'

export default function MysteriousBackground() {
  const [videoError, setVideoError] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const handleError = () => {
      console.log('Video failed to load, using CSS fallback')
      setVideoError(true)
    }

    const handleCanPlay = () => {
      setVideoError(false)
    }

    video.addEventListener('error', handleError)
    video.addEventListener('canplay', handleCanPlay)

    // Try to load the video
    video.load()

    return () => {
      video.removeEventListener('error', handleError)
      video.removeEventListener('canplay', handleCanPlay)
    }
  }, [])

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* Background video/image container */}
      <div className="absolute inset-0">
        {/* Video background - hidden if error or not loaded */}
        {!videoError && (
          <video
            ref={videoRef}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className="absolute inset-0 w-full h-full object-cover"
            style={{ 
              filter: 'brightness(0.25) contrast(1.1)',
              minWidth: '100%',
              minHeight: '100%',
              width: 'auto',
              height: 'auto',
              objectPosition: 'center',
            }}
          >
            {/* Try multiple video sources */}
            <source 
              src="https://videos.pexels.com/video-files/6962279/6962279-hd_1920_1080_30fps.mp4" 
              type="video/mp4" 
            />
            <source 
              src="https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4" 
              type="video/mp4" 
            />
            Your browser does not support the video tag.
          </video>
        )}
        
        {/* Fallback: CSS-based mysterious card playing scene (always visible, more prominent if video fails) */}
        <div 
          className={`absolute inset-0 bg-gradient-to-br from-poker-felt via-poker-dark to-poker-darker transition-opacity duration-1000 ${
            videoError ? 'opacity-100' : 'opacity-30'
          }`}
        >
          {/* Multiple layers for depth */}
          <div className="absolute inset-0 opacity-60">
            {/* Card playing silhouettes using gradients */}
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_25%,rgba(212,175,55,0.3)_0%,transparent_40%),radial-gradient(circle_at_85%_75%,rgba(13,40,24,0.35)_0%,transparent_40%),radial-gradient(circle_at_50%_50%,rgba(0,0,0,0.4)_0%,transparent_60%)]"></div>
            
            {/* Animated card shuffling effects */}
            {[...Array(20)].map((_, i) => (
              <motion.div
                key={i}
                className="absolute poker-card rounded-lg"
                style={{
                  width: `${80 + Math.random() * 40}px`,
                  height: `${120 + Math.random() * 60}px`,
                  left: `${(i * 5) % 100}%`,
                  top: `${(i * 8) % 100}%`,
                  opacity: videoError ? 0.2 + Math.random() * 0.15 : 0.1 + Math.random() * 0.05,
                }}
                animate={{
                  rotate: [0, 360],
                  y: [0, -40, 0],
                  x: [0, 30, 0],
                  scale: [1, 1.15, 1],
                }}
                transition={{
                  duration: 12 + Math.random() * 8,
                  repeat: Infinity,
                  delay: Math.random() * 5,
                  ease: "easeInOut",
                }}
              />
            ))}
            
            {/* Additional floating cards for shuffling effect */}
            {[...Array(12)].map((_, i) => (
              <motion.div
                key={`shuffle-${i}`}
                className="absolute poker-card rounded-lg"
                style={{
                  width: '60px',
                  height: '90px',
                  left: `${15 + (i * 7)}%`,
                  top: `${25 + (i * 6)}%`,
                  opacity: videoError ? 0.15 : 0.08,
                }}
                animate={{
                  rotate: [0, 180, 360],
                  y: [0, -60, 0],
                  x: [0, 40, 0],
                }}
                transition={{
                  duration: 8 + Math.random() * 6,
                  repeat: Infinity,
                  delay: Math.random() * 3,
                  ease: "easeInOut",
                }}
              />
            ))}
          </div>
        </div>
      </div>
      
      {/* Dark overlay layers for mysterious effect - ensures text readability */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/40 to-black/50"></div>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.6)_100%)]"></div>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_0%,rgba(0,0,0,0.3)_50%,transparent_100%)]"></div>
    </div>
  )
}
