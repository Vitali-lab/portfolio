import { createRoot } from 'react-dom/client'
import './styles.css'
import { PortfolioMenu } from './components/PortfolioMenu'

const host = document.getElementById('portfolio-ui')
if (host) createRoot(host).render(<PortfolioMenu />)
