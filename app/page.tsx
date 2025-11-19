'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Card, CardContent } from '@/components/ui/card'
import LoginForm from '@/components/auth/LoginForm'
import { useAuth } from '@/contexts/AuthContext'
import { Users, Trophy, GraduationCap, Zap, ArrowDown, Calendar, MapPin, Check, Menu, X } from 'lucide-react'

export default function Home() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [showLogin, setShowLogin] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    if (!loading && user) {
      router.push('/dashboard')
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-poker-darker">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-poker-primary"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-poker-darker overflow-x-hidden">
      {/* Navigation */}
      <nav className="fixed top-0 w-full z-50 bg-poker-darker/80 backdrop-blur-md border-b border-poker-primary/10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
          <div className="text-2xl font-bold poker-text-gradient">POKEY</div>
          <div className="hidden md:flex gap-8 items-center">
            <a href="#features" className="text-poker-text-secondary hover:text-poker-text-primary transition-colors">Features</a>
            <a href="#how-it-works" className="text-poker-text-secondary hover:text-poker-text-primary transition-colors">How It Works</a>
            <a href="#pricing" className="text-poker-text-secondary hover:text-poker-text-primary transition-colors">Pricing</a>
            <button
              onClick={() => setShowLogin(true)}
              className="poker-button-secondary"
            >
              Sign In
            </button>
            <button
              onClick={() => setShowLogin(true)}
              className="poker-button"
            >
              Get Started
            </button>
          </div>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden text-poker-text-primary"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="min-h-screen flex flex-col items-center justify-center relative px-6 pt-20">
        <div className="max-w-6xl mx-auto text-center">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
          >
            <h1 className="text-6xl md:text-8xl font-bold mb-6 poker-text-gradient tracking-tight">
              POKEY
            </h1>
            <p className="text-2xl md:text-3xl text-poker-text-secondary mb-6 font-light">
              Turn Poker Into Your Network
            </p>
            <p className="text-lg md:text-xl text-poker-text-muted mb-12 max-w-3xl mx-auto leading-relaxed">
              Connect with players, host games, and build your poker legacy at your university. 
              Cut the fluff and keep the essentials—where skill meets fortune.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-16"
          >
            <button
              onClick={() => setShowLogin(true)}
              className="poker-button text-lg"
            >
              Get Started
            </button>
            <button
              onClick={() => setShowLogin(true)}
              className="poker-button-secondary text-lg"
            >
              Sign In
            </button>
          </motion.div>

          {/* Stats */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
            className="grid grid-cols-3 gap-8 max-w-2xl mx-auto"
          >
            {[
              { number: '500+', label: 'Active Players' },
              { number: '50+', label: 'Games Weekly' },
              { number: '10+', label: 'Universities' },
            ].map((stat) => (
              <div key={stat.label} className="text-center">
                <div className="text-3xl font-bold poker-text-gradient mb-1">{stat.number}</div>
                <div className="text-sm text-poker-text-muted">{stat.label}</div>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-32 px-6 bg-poker-dark-blue/30">
        <div className="max-w-7xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-20"
          >
            <h2 className="text-4xl md:text-5xl font-bold poker-text-gradient mb-4">
              Core Features
            </h2>
            <p className="text-xl text-poker-text-muted max-w-2xl mx-auto">
              Everything you need to connect, compete, and create unforgettable poker experiences
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                icon: Users,
                title: 'Connect Players',
                description: 'Find and connect with poker enthusiasts from your university. Build your network and discover new opponents.',
                features: ['Player profiles', 'University filtering', 'Direct messaging'],
              },
              {
                icon: Trophy,
                title: 'Host Games',
                description: 'Create and manage your own poker games. Set buy-ins, choose locations, and build your reputation as a host.',
                features: ['Custom game settings', 'Location management', 'Player tracking'],
              },
              {
                icon: GraduationCap,
                title: 'Multi-University',
                description: 'Expand beyond your campus. Connect with players from universities across the country as we grow.',
                features: ['Cross-campus play', 'University rankings', 'Expanding network'],
              },
            ].map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 50 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: index * 0.1 }}
              >
                <Card className="poker-card p-8 h-full hover:border-poker-primary/40 transition-all">
                  <CardContent className="p-0">
                    <div className="w-14 h-14 rounded-xl bg-primary-gradient flex items-center justify-center mb-6">
                      <feature.icon className="w-7 h-7 text-white" />
                    </div>
                    <h3 className="text-2xl font-bold text-poker-text-primary mb-4">{feature.title}</h3>
                    <p className="text-poker-text-muted mb-6 leading-relaxed">{feature.description}</p>
                    <ul className="space-y-2">
                      {feature.features.map((item) => (
                        <li key={item} className="flex items-center gap-2 text-poker-text-secondary text-sm">
                          <Check className="w-4 h-4 text-poker-primary" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="py-32 px-6">
        <div className="max-w-7xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-20"
          >
            <h2 className="text-4xl md:text-5xl font-bold poker-text-gradient mb-4">
              How It Works
            </h2>
            <p className="text-xl text-poker-text-muted max-w-2xl mx-auto">
              Get started in minutes and transform your poker experience
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            {[
              { step: '01', title: 'Sign Up', description: 'Create your account and select your university' },
              { step: '02', title: 'Explore', description: 'Browse active games and connect with players' },
              { step: '03', title: 'Join or Host', description: 'Join existing games or create your own' },
              { step: '04', title: 'Play', description: 'Show your skills and build your reputation' },
            ].map((item, index) => (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, x: -50 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: index * 0.15 }}
                className="relative"
              >
                <div className="text-5xl font-bold poker-text-gradient mb-4 opacity-20">{item.step}</div>
                <h3 className="text-xl font-bold text-poker-text-primary mb-3">{item.title}</h3>
                <p className="text-poker-text-muted leading-relaxed">{item.description}</p>
                {index < 3 && (
                  <div className="hidden md:block absolute top-8 left-full w-full h-0.5 bg-poker-primary/20 transform translate-x-4">
                    <div className="absolute right-0 top-1/2 transform -translate-y-1/2 w-2 h-2 rounded-full bg-poker-primary/40"></div>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Login/Signup Section */}
      <section className="py-32 px-6 bg-poker-dark-blue/30">
        <div className="max-w-2xl w-full mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-12"
          >
            <h2 className="text-4xl md:text-5xl font-bold poker-text-gradient mb-4">
              Ready to Play?
            </h2>
            <p className="text-xl text-poker-text-muted">
              Join the elite poker network at your university
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <Card className="poker-card p-8 md:p-12">
              <CardContent className="p-0">
                <LoginForm />
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 border-t border-poker-primary/10">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-poker-text-muted text-sm">
            © 2025 Pokey. Making poker more connected, one game at a time.
          </p>
        </div>
      </footer>

      {/* Login Modal */}
      {showLogin && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setShowLogin(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md"
          >
            <Card className="poker-card p-8">
              <CardContent className="p-0">
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-2xl font-bold poker-text-gradient">Get Started</h3>
                  <button
                    onClick={() => setShowLogin(false)}
                    className="text-poker-text-muted hover:text-poker-text-primary transition-colors"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <LoginForm />
              </CardContent>
            </Card>
          </motion.div>
        </motion.div>
      )}
    </div>
  )
}
