import Link from 'next/link'
import type { ReactNode } from 'react'
import { Wordmark } from './Wordmark'

export interface HeaderLink {
  to: string
  name: string
  /** The visitor is on this page or on one that belongs to it. */
  current: boolean
}

interface Props {
  links: HeaderLink[]
  night?: boolean
  /** The quieter line under the pages. */
  children?: ReactNode
}

export function Header({ links, night = false, children }: Props) {
  return (
    <header className="header" data-night={night || undefined}>
      <Link className="brand" href="/">
        <Wordmark small night={night} />
      </Link>
      <nav aria-label="Main">
        <ul>
          {links.map(({ to, name, current }) => (
            <li key={to}>
              <Link href={to} aria-current={current ? 'page' : undefined}>
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </header>
  )
}
