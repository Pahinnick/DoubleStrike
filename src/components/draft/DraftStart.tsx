import { useEffect, useState } from 'react'
import { DRAFT_TABLE_COUNT } from '../../draft/draftEngine'
import type { CubeSummary } from '../../draft/types'
import type { DraftSession } from '../../draft/useDraftSession'
import { DRAFT_MAX_PLAYERS, isValidRoomCode } from '../../net/protocol'
import { listCubes } from '../../storage/cubeRepository'
import { PrivacyNotice } from '../playtest/MultiplayerModal'
import DraftShell, { DraftGroup, DraftPane } from './DraftShell'

type Props = {
  profileId: string
  session: DraftSession
  onClose: () => void
  onHost: () => void
  /** Open the cube screen on this cube, or on a new one. */
  onEditCube: (cubeId: string | null) => void
  /** Host a room with this cube already picked. */
  onDraftCube: (cubeId: string) => void
}

/** Draft mode before joining a room: host, join or rejoin one, and your cubes. */
function DraftStart({ profileId, session, onClose, onHost, onEditCube, onDraftCube }: Props) {
  const [code, setCode] = useState('')
  const [cubes, setCubes] = useState<CubeSummary[] | null>(null)

  useEffect(() => {
    let cancelled = false
    void listCubes(profileId).then((list) => {
      if (!cancelled) setCubes(list)
    })
    return () => {
      cancelled = true
    }
  }, [profileId])

  const trouble = session.status === 'error' || session.status === 'closed'
  const connecting = session.status === 'connecting'

  return (
    <DraftShell
      title="Draft"
      actions={
        <button type="button" onClick={onClose}>
          Back to deck editor
        </button>
      }
    >
      <DraftPane label="Cubes" side="left">
        <div className="draft-pane__head">
          <h2>Your cubes</h2>
          <button type="button" className="draft-small" onClick={() => onEditCube(null)}>
            New cube
          </button>
        </div>
        {cubes && cubes.length > 0 && (
          <ul className="draft-list">
            {cubes.map((cube) => (
              <li key={cube.id} className="draft-row">
                <span className="draft-row__name">
                  <strong>{cube.name}</strong>
                  <small>{cube.cardCount} cards</small>
                </span>
                <button type="button" className="draft-small" aria-label={`Edit ${cube.name}`} onClick={() => onEditCube(cube.id)}>
                  Edit
                </button>
                <button type="button" className="draft-small" aria-label={`Draft ${cube.name}`} disabled={connecting} onClick={() => onDraftCube(cube.id)}>
                  Draft
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="draft-dim">
          A cube is your own list of cards to draft from, instead of set boosters.
          {cubes && cubes.length > 0 ? ' Draft opens a room with that cube picked.' : ' Add one to draft it here.'}
        </p>
      </DraftPane>

      <DraftPane label="Start a draft">
        <h2>Start a draft</h2>
        <p className="draft-dim draft-measure">
          Draft set boosters or a cube with up to {DRAFT_MAX_PLAYERS - 1} friends, at {DRAFT_TABLE_COUNT === 3 ? 'three' : DRAFT_TABLE_COUNT} tables of two. Whoever shares your table
          is your first opponent.
        </p>
        {connecting && (
          <div className="draft-banner" role="status">
            <p>{session.statusDetail ?? 'Connecting…'}</p>
            <button type="button" onClick={session.leave}>
              Cancel
            </button>
          </div>
        )}
        {trouble && (
          <div className="draft-banner draft-banner--bad" role="alert">
            <p>{session.statusDetail ?? 'The session ended.'}</p>
            <button type="button" onClick={session.leave}>
              OK
            </button>
          </div>
        )}
        {session.status === 'idle' && session.savedRejoin && (
          <DraftGroup id="rejoin" title="Rejoin" count={`Room ${session.savedRejoin.roomCode}`}>
            <p className="draft-dim">You left a draft in progress. Rejoin to get your seat, packs and picks back.</p>
            <div className="draft-buttons">
              <button type="button" className="draft-primary" onClick={() => void session.rejoinSaved()}>
                Rejoin draft
              </button>
              <button type="button" onClick={session.forgetSaved}>
                Dismiss
              </button>
            </div>
          </DraftGroup>
        )}
        {session.status === 'idle' && (
          <>
            <DraftGroup id="host" title="Host" count={`Up to ${DRAFT_MAX_PLAYERS} players`}>
              <p className="draft-dim">Open a room, share its code, then choose the packs.</p>
              <div className="draft-buttons">
                <button type="button" className={session.savedRejoin ? undefined : 'draft-primary'} onClick={onHost}>
                  Host a draft
                </button>
              </div>
            </DraftGroup>
            <DraftGroup id="join" title="Join" count="Needs a code">
              <form
                className="draft-join"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (isValidRoomCode(code)) void session.join(code).catch(() => undefined)
                }}
              >
                <label className="draft-field">
                  Room code
                  <input type="text" placeholder="6 characters" value={code} maxLength={6} onChange={(event) => setCode(event.target.value.toUpperCase())} />
                </label>
                <button type="submit" disabled={!isValidRoomCode(code)}>
                  Join draft
                </button>
              </form>
            </DraftGroup>
          </>
        )}
        <PrivacyNotice />
      </DraftPane>
    </DraftShell>
  )
}

export default DraftStart
