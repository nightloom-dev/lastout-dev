import { useCallback, useState, type ComponentProps, type MouseEvent } from 'react'
import { useBeat } from '../../shared/dazzle/ui/hooks'
import { LIST, pollAt, type Poll } from './vote'

/** Starts from the time the server wrote the page at, and is right as soon as the page has come to life. */
export function usePoll(now: number): Poll {
  const [poll, setPoll] = useState(() => pollAt(now))
  const look = useCallback(() => {
    const next = pollAt(Date.now())
    setPoll((was) => (was.left === next.left ? was : next))
  }, [])
  useBeat(look, 1000)
  return poll
}

/**
 * The list opens our page in a tab of its own, so the way back is to close it.
 * A tab that was opened some other way cannot be closed: then we go to the list.
 */
function goBack(e: MouseEvent) {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return
  e.preventDefault()
  window.close()
  window.setTimeout(() => window.location.assign(LIST), 300)
}

interface Props extends Omit<ComponentProps<'a'>, 'href' | 'className' | 'onClick'> {
  /** The visitor came from the list: the way to vote is back. */
  fromList: boolean
}

/** The one thing we ask for. Same words and same paint wherever it stands. */
export function VoteLink({ fromList, ...rest }: Props) {
  if (fromList) {
    return (
      <a {...rest} className="slab yours" href={LIST} onClick={goBack}>
        Back to the vote
      </a>
    )
  }
  return (
    <a {...rest} className="slab yours" href={LIST} target="_blank" rel="noopener">
      Vote for LastOut
    </a>
  )
}
