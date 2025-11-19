# Pokey - Elite Poker Network

A modern, luxury poker-themed platform for connecting poker players and hosting games at universities.

## Features

- 🎴 **Luxury Poker-Themed Design** - Dim-lit, bougie aesthetic with gold accents
- 🔐 **Authentication System** - Secure login and signup with university selection
- 🎮 **Game Hosting** - Create and manage poker games
- 👥 **Player Network** - Connect with players from your university
- 🏫 **Multi-University Support** - Expandable architecture for multiple universities
- 📱 **Responsive Design** - Works seamlessly on all devices

## Tech Stack

- **Next.js 14** - React framework with App Router
- **TypeScript** - Type-safe development
- **Supabase** - PostgreSQL database with authentication
- **Tailwind CSS** - Utility-first styling
- **Framer Motion** - Smooth animations
- **React Hook Form** - Form management
- **Zod** - Schema validation

## Getting Started

1. Install dependencies:
```bash
npm install
```

2. **Set up the database** (Required):
   - Follow the instructions in [SETUP_DATABASE.md](./SETUP_DATABASE.md)
   - Create a Supabase account and project
   - Run the SQL script to create tables
   - Add your API keys to `.env.local`

3. Run the development server:
```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser

## Project Structure

```
├── app/
│   ├── dashboard/        # Dashboard pages
│   ├── globals.css       # Global styles
│   ├── layout.tsx        # Root layout
│   └── page.tsx          # Login page
├── components/
│   ├── auth/             # Authentication components
│   ├── dashboard/        # Dashboard components
│   └── ui/               # Reusable UI components
├── contexts/             # React contexts (Auth)
├── lib/                  # Utility functions
└── public/               # Static assets
```

## Features in Detail

### Authentication
- Login/Signup with email and password
- University selection during signup
- Persistent sessions with localStorage

### Dashboard
- View active games
- See player statistics
- Host new games
- Connect with other players

### Game Hosting
- Create games with custom details
- Set buy-in amounts
- Choose game types
- Set location and time

### Multi-University Support
- Easy expansion to new universities
- University-specific filtering
- Cross-university player discovery

## Future Enhancements

- Real-time game updates
- In-app messaging
- Payment integration
- Tournament brackets
- Player rankings and leaderboards
- Mobile app

## License

MIT

