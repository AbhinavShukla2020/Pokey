'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Card, CardContent } from '@/components/ui/card'
import LoginForm from '@/components/auth/LoginForm'
import { useAuth } from '@/contexts/AuthContext'
import { Users, Trophy, GraduationCap, Zap, ArrowDown, Calendar, MapPin, Check, Menu, X, ChevronDown, MessageSquare, Gamepad2, Star, TrendingUp, Award, Sparkles } from 'lucide-react'

export default function Home() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [showLogin, setShowLogin] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [openFaq, setOpenFaq] = useState<number | null>(null)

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

  const faqs = [
    {
      question: 'How does Pokey work?',
      answer: 'Pokey connects poker players at universities. Sign up, select your university, and instantly access a network of players. Browse active games, join existing ones, or host your own. Track your games, connect with players, and build your poker reputation—all in one platform.'
    },
    {
      question: 'Do I need to be a student to join?',
      answer: 'Yes, Pokey is designed for university students. When you sign up, you\'ll select your university to connect with players from your campus and other participating universities.'
    },
    {
      question: 'How do I host a game?',
      answer: 'Once you\'re signed in, navigate to the Games section and click "Create Game". Set your buy-in amount, choose a location, set the date and time, and invite players. You can manage all aspects of your game from your dashboard.'
    },
    {
      question: 'Is my information secure?',
      answer: 'Yes. We follow strict data privacy standards and keep all your information encrypted and secure. You maintain full control over your profile and game data.'
    },
    {
      question: 'Can I play with players from other universities?',
      answer: 'Yes! As Pokey grows, we\'re expanding to include players from universities across the country. You can connect and play with players from any participating university.'
    }
  ]

  return (
    <div className="min-h-screen bg-poker-darker overflow-x-hidden">
      {/* Navigation */}
      <nav className="fixed top-0 w-full z-50 bg-poker-darker/95 backdrop-blur-md border-b border-poker-primary/10">
        <div className="max-w-7xl mx-auto px-6 py-5 flex justify-between items-center">
          <div className="text-2xl font-bold poker-text-gradient">Pokey</div>
          <div className="hidden md:flex gap-10 items-center">
            <a href="#features" className="text-poker-text-secondary hover:text-poker-text-primary transition-colors text-sm font-medium">Features</a>
            <a href="#how-it-works" className="text-poker-text-secondary hover:text-poker-text-primary transition-colors text-sm font-medium">How it works</a>
            <a href="#faq" className="text-poker-text-secondary hover:text-poker-text-primary transition-colors text-sm font-medium">FAQ</a>
            <button
              onClick={() => setShowLogin(true)}
              className="text-poker-text-secondary hover:text-poker-text-primary transition-colors text-sm font-medium"
            >
              Sign In
            </button>
            <button
              onClick={() => setShowLogin(true)}
              className="poker-button text-sm px-6 py-2.5"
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
      <section className="min-h-screen flex flex-col items-center justify-center relative px-6 pt-32 pb-32 overflow-hidden">
        {/* Enhanced Background gradient overlay */}
        <div className="absolute inset-0 pointer-events-none">
          <div 
            className="absolute top-0 left-0 w-1/2 h-1/2 blur-3xl opacity-30 animate-pulse"
            style={{
              background: 'radial-gradient(circle, rgba(16, 185, 129, 0.3) 0%, transparent 70%)'
            }}
          ></div>
          <div 
            className="absolute top-0 right-0 w-1/2 h-1/2 blur-3xl opacity-25 animate-pulse"
            style={{
              background: 'radial-gradient(circle, rgba(168, 85, 247, 0.25) 0%, transparent 70%)',
              animationDelay: '1s'
            }}
          ></div>
          <div 
            className="absolute bottom-0 right-0 w-1/2 h-1/2 blur-3xl opacity-40 animate-pulse"
            style={{
              background: 'radial-gradient(circle, rgba(20, 184, 166, 0.3) 0%, transparent 70%)',
              animationDelay: '0.5s'
            }}
          ></div>
          <div 
            className="absolute bottom-0 left-0 w-1/2 h-1/2 blur-3xl opacity-20 animate-pulse"
            style={{
              background: 'radial-gradient(circle, rgba(59, 130, 246, 0.2) 0%, transparent 70%)',
              animationDelay: '1.5s'
            }}
          ></div>
        </div>
        <div className="max-w-5xl mx-auto text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.3, type: "spring", stiffness: 200 }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-poker-primary/10 border border-poker-primary/30 mb-8"
            >
              <Sparkles className="w-4 h-4 text-poker-primary" />
              <span className="text-sm text-poker-text-secondary">Elite Poker Network for Universities</span>
            </motion.div>
            <h1 className="text-6xl md:text-7xl lg:text-8xl font-bold mb-10 text-poker-text-primary tracking-tight leading-tight">
              Find games.
              <br />
              <span className="poker-text-gradient-rainbow animated-gradient">Find players.</span>
            </h1>
            <p className="text-xl md:text-2xl text-poker-text-secondary mb-16 max-w-3xl mx-auto leading-relaxed font-light">
              Connect with poker players at your university instantly. Browse active games, join tables, or host your own—all in one place.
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
              className="poker-button text-base px-8 py-4 shadow-rainbow-glow"
            >
              Get Started
            </button>
            <button
              onClick={() => setShowLogin(true)}
              className="poker-button-secondary text-base px-8 py-4"
            >
              Learn more
            </button>
          </motion.div>

          {/* Stats Showcase */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.4 }}
            className="grid grid-cols-2 md:grid-cols-4 gap-6 max-w-4xl mx-auto"
          >
            {[
              { label: 'Active Players', value: '2.5K+', icon: Users, color: 'text-poker-primary' },
              { label: 'Games Hosted', value: '500+', icon: Trophy, color: 'text-poker-gold' },
              { label: 'Universities', value: '25+', icon: GraduationCap, color: 'text-poker-purple' },
              { label: 'Avg ROI', value: '+18%', icon: TrendingUp, color: 'text-poker-green' },
            ].map((stat, index) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.5 + index * 0.1 }}
                className="poker-card p-6 poker-card-hover"
              >
                <stat.icon className={`w-8 h-8 ${stat.color} mb-3 mx-auto`} />
                <div className="text-3xl font-bold poker-text-gradient mb-1">{stat.value}</div>
                <div className="text-sm text-poker-text-muted">{stat.label}</div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Testimonials Section */}
      <section className="py-32 md:py-40 px-6 bg-poker-dark-blue/20">
        <div className="max-w-7xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-20"
          >
            <h2 className="text-4xl md:text-5xl font-bold text-poker-text-primary mb-6">
              What players are saying
            </h2>
            <p className="text-xl text-poker-text-secondary max-w-2xl mx-auto">
              Join thousands of players already using Pokey
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                name: 'Alex Chen',
                university: 'Stanford',
                rating: 5,
                text: 'Pokey completely transformed how I find games. The network is incredible and I\'ve met so many great players.',
                profit: '+$1,250'
              },
              {
                name: 'Sarah Johnson',
                university: 'MIT',
                rating: 5,
                text: 'Best platform for university poker players. Easy to use, beautiful design, and the community is amazing.',
                profit: '+$795'
              },
              {
                name: 'Mike Davis',
                university: 'Berkeley',
                rating: 5,
                text: 'I\'ve hosted 10+ games through Pokey. The management tools are perfect and players always show up.',
                profit: '+$2,240'
              },
            ].map((testimonial, index) => (
              <motion.div
                key={testimonial.name}
                initial={{ opacity: 0, y: 50 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: index * 0.15 }}
              >
                <Card className="poker-card p-8 h-full poker-card-hover">
                  <CardContent className="p-0">
                    <div className="flex items-center gap-1 mb-4">
                      {[...Array(testimonial.rating)].map((_, i) => (
                        <Star key={i} className="w-5 h-5 fill-poker-gold text-poker-gold" />
                      ))}
                    </div>
                    <p className="text-poker-text-secondary mb-6 leading-relaxed">
                      "{testimonial.text}"
                    </p>
                    <div className="flex items-center justify-between pt-4 border-t border-poker-primary/20">
                      <div>
                        <div className="font-semibold text-poker-text-primary">{testimonial.name}</div>
                        <div className="text-sm text-poker-text-muted">{testimonial.university}</div>
                      </div>
                      <div className="text-lg font-bold poker-text-gradient">{testimonial.profit}</div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Section 1 */}
      <section id="features" className="py-32 md:py-40 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-center mb-40">
            <motion.div
              initial={{ opacity: 0, x: -50 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
            >
              <h2 className="text-4xl md:text-5xl font-bold text-poker-text-primary mb-8 leading-tight">
                Connect players automatically
              </h2>
              <p className="text-xl text-poker-text-secondary mb-10 leading-relaxed">
                Find and connect with poker enthusiasts from your university instantly. Build your network and discover new opponents without the manual work.
              </p>
              <button
                onClick={() => setShowLogin(true)}
                className="text-poker-primary hover:text-poker-primary-light transition-colors font-medium"
              >
                Get started →
              </button>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, x: 50 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="relative"
            >
              <Card className="poker-card p-8">
                <CardContent className="p-0 space-y-4">
                  {[
                    { icon: Users, text: 'Browse Players', status: 'Active' },
                    { icon: Gamepad2, text: 'Join Game', status: 'New' },
                    { icon: MessageSquare, text: 'Message Players', status: 'Updated' },
                  ].map((item, i) => (
                    <div key={i} className="flex items-center gap-4 p-4 rounded-lg bg-poker-dark-blue/30 hover:bg-poker-dark-blue/50 transition-colors">
                      <div className="w-10 h-10 rounded-lg bg-primary-gradient flex items-center justify-center">
                        <item.icon className="w-5 h-5 text-white" />
                      </div>
                      <div className="flex-1">
                        <div className="text-poker-text-primary font-medium">{item.text}</div>
                      </div>
                      <span className="text-xs px-2 py-1 rounded bg-poker-primary/20 text-poker-primary">{item.status}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </motion.div>
          </div>

          {/* Feature Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {[
              {
                icon: Trophy,
                title: 'Host Games',
                description: 'Create and manage your own poker games. Set buy-ins, choose locations, and build your reputation as a host.',
                gradient: 'primary-gradient',
                glow: 'primary-glow'
              },
              {
                icon: Users,
                title: 'Player Network',
                description: 'Find and connect with poker enthusiasts from your university. Build your network and discover new opponents.',
                gradient: 'purple-gradient',
                glow: 'purple-glow'
              },
              {
                icon: GraduationCap,
                title: 'Multi-University',
                description: 'Expand beyond your campus. Connect with players from universities across the country as we grow.',
                gradient: 'blue-gradient',
                glow: 'blue-glow'
              },
            ].map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 50 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: index * 0.1 }}
              >
                <Card className="poker-card p-10 h-full hover:border-poker-primary/40 transition-all poker-card-hover">
                  <CardContent className="p-0">
                    <div 
                      className={`w-12 h-12 rounded-xl flex items-center justify-center mb-8 ${
                        feature.gradient === 'primary-gradient' ? 'bg-primary-gradient shadow-primary-glow' :
                        feature.gradient === 'purple-gradient' ? 'bg-purple-gradient shadow-purple-glow' :
                        'bg-blue-gradient shadow-blue-glow'
                      }`}
                    >
                      <feature.icon className="w-6 h-6 text-white" />
                    </div>
                    <h3 className="text-2xl font-bold text-poker-text-primary mb-5">{feature.title}</h3>
                    <p className="text-poker-text-secondary leading-relaxed">{feature.description}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="py-32 md:py-40 px-6 bg-poker-dark-blue/20">
        <div className="max-w-7xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-24"
          >
            <h2 className="text-4xl md:text-5xl font-bold text-poker-text-primary mb-6">
              How it works
            </h2>
            <p className="text-xl text-poker-text-secondary max-w-2xl mx-auto">
              3 simple steps to get started
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-16 max-w-5xl mx-auto">
            {[
              { 
                step: '1', 
                title: 'Sign up', 
                description: 'Create your account and select your university. We\'ll generate your profile and connect you with players instantly.' 
              },
              { 
                step: '2', 
                title: 'Join or host a game', 
                description: 'Browse active games in your area or create your own. Set your preferences and let Pokey handle the rest.' 
              },
              { 
                step: '3', 
                title: 'Play and connect', 
                description: 'Show your skills, build your reputation, and connect with players. Track your games and grow your network.' 
              },
            ].map((item, index) => (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 50 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: index * 0.15 }}
                className="text-center"
              >
                <div className="text-6xl font-bold poker-text-gradient mb-8 opacity-20">{item.step}</div>
                <h3 className="text-2xl font-bold text-poker-text-primary mb-5">{item.title}</h3>
                <p className="text-poker-text-secondary leading-relaxed">{item.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="py-32 md:py-40 px-6">
        <div className="max-w-4xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-20"
          >
            <h2 className="text-4xl md:text-5xl font-bold text-poker-text-primary mb-6">
              Frequently asked questions
            </h2>
          </motion.div>

          <div className="space-y-5">
            {faqs.map((faq, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: index * 0.1 }}
              >
                <Card className="poker-card">
                  <CardContent className="p-0">
                    <button
                      onClick={() => setOpenFaq(openFaq === index ? null : index)}
                      className="w-full px-8 py-6 flex justify-between items-center text-left hover:bg-poker-dark-blue/30 transition-colors"
                    >
                      <span className="text-lg font-semibold text-poker-text-primary pr-8">{faq.question}</span>
                      <ChevronDown
                        className={`w-5 h-5 text-poker-text-secondary flex-shrink-0 transition-transform ${
                          openFaq === index ? 'transform rotate-180' : ''
                        }`}
                      />
                    </button>
                    {openFaq === index && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="px-8 pb-6"
                      >
                        <p className="text-poker-text-secondary leading-relaxed pt-3">{faq.answer}</p>
                      </motion.div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-32 md:py-40 px-6 bg-poker-dark-blue/30">
        <div className="max-w-4xl mx-auto text-center">
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
          >
            <h2 className="text-4xl md:text-5xl font-bold text-poker-text-primary mb-8">
              Ready to play?
            </h2>
            <p className="text-xl text-poker-text-secondary mb-12 max-w-2xl mx-auto">
              Join the poker network at your university and start connecting with players today.
            </p>
            <button
              onClick={() => setShowLogin(true)}
              className="poker-button text-base px-8 py-4"
            >
              Get Started
            </button>
          </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-16 px-6 border-t border-poker-primary/10">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-center gap-8">
            <div className="text-xl font-bold poker-text-gradient">Pokey</div>
            <div className="flex gap-8 text-sm">
              <a href="#features" className="text-poker-text-muted hover:text-poker-text-primary transition-colors">Features</a>
              <a href="#how-it-works" className="text-poker-text-muted hover:text-poker-text-primary transition-colors">How it works</a>
              <a href="#faq" className="text-poker-text-muted hover:text-poker-text-primary transition-colors">FAQ</a>
            </div>
            <p className="text-poker-text-muted text-sm">
              © 2025 Pokey. All rights reserved.
            </p>
          </div>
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
            className="w-full max-w-md relative z-50"
          >
            <Card className="poker-card p-8 relative">
              <CardContent className="p-0">
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-2xl font-bold poker-text-gradient">Get Started</h3>
                  <button
                    onClick={() => setShowLogin(false)}
                    className="text-poker-text-muted hover:text-poker-text-primary transition-colors p-1"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <div className="relative">
                  <LoginForm />
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </motion.div>
      )}
    </div>
  )
}
