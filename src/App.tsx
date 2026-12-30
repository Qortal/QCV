import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { CvPage } from './components/CvPage';
import { Home } from './components/Home';
import { Icon } from './components/Icon';
import { PinnedPage, type PinFilter } from './components/PinnedPage';
import { SearchBox } from './components/SearchBox';
import type { SectionId } from './components/sections';
import { useToast } from './components/toastContext';
import { cx } from './lib/cx';
import { askUserAddress, canAskHub, errorText, isDecline } from './lib/hub';
import { readViewer, type Viewer } from './lib/minters';
import { hrefOf, navigate, useRoute, type Route } from './lib/router';
import { setTheme, useTheme } from './lib/theme';

const NONE: ReadonlySet<SectionId> = new Set();

export function App() {
  const route = useRoute();
  const toast = useToast();
  // Who is using QCV: asked for only when they want their own CV, to nominate or to see QORT, and kept for this visit only.
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [asking, setAsking] = useState(false);
  const [hidden, setHidden] = useState(NONE);
  const [filter, setFilter] = useState<PinFilter>('all');
  const theme = useTheme();
  const other = theme === 'dark' ? 'light' : 'dark';
  const mainRef = useRef<HTMLElement>(null);
  const where = route.page === 'cv' ? route.who : route.page === 'pinned' ? '/pinned' : '';
  const lastWhere = useRef(where);

  // A new page: a keyboard or screen reader carries on from its start.
  useEffect(() => {
    if (lastWhere.current !== where && where) mainRef.current?.focus({ preventScroll: true });
    lastWhere.current = where;
  }, [where]);

  const signIn = async (): Promise<Viewer | null> => {
    if (viewer) return viewer;
    if (asking) return null;
    setAsking(true);
    try {
      const address = await askUserAddress();
      if (!address) throw new Error('Hub didn’t say who you are.');
      const read = await readViewer(address);
      setViewer(read);
      return read;
    } catch (e) {
      if (!isDecline(e)) toast(`Couldn’t sign you in: ${errorText(e)}`, 'error');
      return null;
    } finally {
      setAsking(false);
    }
  };

  const openMine = async () => {
    const me = await signIn();
    if (me) navigate({ page: 'cv', who: me.address });
  };

  const follow = (to: Route) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(to);
  };

  return (
    <>
      <header className={cx('top', where && 'has-search')}>
        <a className="top-logo" href={hrefOf({ page: 'home' })} onClick={follow({ page: 'home' })}>
          <img src="logo.png" alt="" width={34} height={34} />
          <span className="top-logo-text">QCV</span>
        </a>
        {where ? (
          <>
            <div className="top-search">
              <SearchBox />
            </div>
            <a
              className="btn btn-text top-pinned"
              href={hrefOf({ page: 'pinned' })}
              aria-current={route.page === 'pinned' ? 'page' : undefined}
              aria-label="Pinned CVs"
              onClick={follow({ page: 'pinned' })}
            >
              <Icon name="pin" />
              <span className="top-word">Pinned CVs</span>
            </a>
            {canAskHub() ? (
              <button type="button" className="btn btn-text" aria-label="My CV" onClick={() => void openMine()} disabled={asking}>
                <Icon name="person" />
                <span className="top-word">My CV</span>
              </button>
            ) : null}
          </>
        ) : null}
        <button
          type="button"
          className="icon-btn top-theme"
          aria-label={`Use the ${other} theme`}
          title={`Use the ${other} theme`}
          onClick={() => setTheme(other)}
        >
          <Icon name={other === 'light' ? 'sun' : 'moon'} />
        </button>
      </header>
      <main className="page" ref={mainRef} tabIndex={-1}>
        {route.page === 'cv' ? (
          <CvPage
            key={where}
            who={where}
            viewer={viewer}
            asking={asking}
            onSignIn={() => void signIn()}
            hidden={hidden}
            onHide={setHidden}
          />
        ) : route.page === 'pinned' ? (
          <PinnedPage
            viewer={viewer}
            asking={asking}
            filter={filter}
            onFilter={setFilter}
            onSignIn={() => void signIn()}
            onMine={() => void openMine()}
          />
        ) : (
          <Home onMine={() => void openMine()} asking={asking} />
        )}
      </main>
    </>
  );
}
