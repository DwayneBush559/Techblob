-- Add non-YouTube multi-platform video sources (Vimeo, Dailymotion, PeerTube)
ALTER TYPE "VideoSource" ADD VALUE IF NOT EXISTS 'VIMEO';
ALTER TYPE "VideoSource" ADD VALUE IF NOT EXISTS 'DAILYMOTION';
ALTER TYPE "VideoSource" ADD VALUE IF NOT EXISTS 'PEERTUBE';
