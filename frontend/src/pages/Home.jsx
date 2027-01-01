import { useAuth } from '../auth/useAuth.js'
import Loader from '../components/Loader.jsx'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import Feed from './Feed.jsx'
import Landing from './Landing.jsx'

export default function Home() {
  const { user, guest, loading } = useAuth()
  const phone = useMediaQuery('(max-width: 879px)')
  if (loading) return phone ? <div className="reels"><Loader kind="reel" /></div> : <div className="wrap"><Loader kind="cards" /></div>
  return user || guest ? <Feed /> : <Landing />
}
