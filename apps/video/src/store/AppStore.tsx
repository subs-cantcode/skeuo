import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CHANNELS } from '../data/channels';
import { SEED_COMMENTS } from '../data/comments';
import { VIDEOS } from '../data/videos';
import type { Channel, Comment, Playlist, Toast, Video, Vote } from '../types';
import { AccountApiError, accountApi, toChannel, type AccountProfile, type LoginInput, type RegisterInput } from '../lib/accountApi';
import { loadJson, saveJson } from './persistence';

export type Profile = AccountProfile;

interface LocalLibrary {
  subscriptions: string[];
  votes: Record<string, Vote>;
  comments: Comment[];
  playlists: Playlist[];
  drafts: Video[];
}

interface ActiveState extends LocalLibrary {
  profile: Profile | null;
}

const STORAGE_KEY = 'skeuo.video.library.v2';

function libraryKey(profile: Profile | null): string {
  return STORAGE_KEY + ':' + (profile ? 'account:' + profile.id : 'guest');
}

function readState(profile: Profile | null = null): ActiveState {
  const stored = loadJson<Partial<LocalLibrary>>(libraryKey(profile), {}) ?? {};
  return {
    profile,
    subscriptions: Array.isArray(stored.subscriptions) ? stored.subscriptions : [],
    votes: stored.votes ?? {},
    comments: Array.isArray(stored.comments) ? stored.comments : [],
    playlists: Array.isArray(stored.playlists) ? stored.playlists : [],
    // Object URLs die with the tab; drop them so the watch page can explain
    // that the local file is no longer attached instead of showing a dead player.
    drafts: Array.isArray(stored.drafts)
      ? stored.drafts.map((draft: Video) => ({
          ...draft,
          src: draft.src.startsWith('blob:') ? '' : draft.src,
        }))
      : [],
  };
}

interface StoreValue extends ActiveState {
  authPending: boolean;
  authUnavailable: boolean;
  accountsNotConfigured: boolean;
  channelsUnavailable: boolean;
  videos: Video[];
  channels: Channel[];
  ownChannel: Channel | null;
  getChannel: (id: string) => Channel | undefined;
  getVideo: (id: string) => Video | undefined;
  commentsFor: (videoId: string) => Comment[];
  isSubscribed: (channelId: string) => boolean;
  signIn: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  signOut: () => Promise<void>;
  toggleSubscribe: (channelId: string) => void;
  setVote: (videoId: string, vote: Vote) => void;
  addComment: (videoId: string, body: string) => boolean;
  deleteComment: (commentId: string) => void;
  toggleSpam: (commentId: string) => void;
  createPlaylist: (name: string) => Playlist | null;
  renamePlaylist: (playlistId: string, name: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addToPlaylist: (playlistId: string, videoId: string) => boolean;
  removeFromPlaylist: (playlistId: string, videoId: string) => void;
  movePlaylistItem: (playlistId: string, videoId: string, direction: -1 | 1) => void;
  videosInPlaylist: (playlistId: string) => Video[];
  addDraft: (video: Video) => void;
  toasts: Toast[];
  toast: (message: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ActiveState>(() => readState());
  const [authPending, setAuthPending] = useState(true);
  const [authUnavailable, setAuthUnavailable] = useState(false);
  const [accountsNotConfigured, setAccountsNotConfigured] = useState(false);
  const [channelsUnavailable, setChannelsUnavailable] = useState(false);
  const [accountChannels, setAccountChannels] = useState<Channel[]>([]);
  const authChange = useRef(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const { profile, ...library } = state;
    saveJson(libraryKey(profile), library);
  }, [state]);

  useEffect(() => {
    const controller = new AbortController();
    const version = authChange.current;
    accountApi.me(controller.signal).then(({ user }) => {
      if (!controller.signal.aborted && authChange.current === version) {
        setState((current) => user ? readState(user) : current);
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted && authChange.current === version) {
        setAuthUnavailable(true);
        setAccountsNotConfigured(error instanceof AccountApiError && error.code === 'ACCOUNTS_NOT_CONFIGURED');
      }
    }).finally(() => {
      if (!controller.signal.aborted && authChange.current === version) setAuthPending(false);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    accountApi.channels(controller.signal).then((channels) => {
      if (!controller.signal.aborted) {
        setAccountChannels(channels);
        setChannelsUnavailable(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setChannelsUnavailable(true);
    });
    return () => controller.abort();
  }, [state.profile?.id]);

  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: Toast['tone'] = 'info') => {
      toastId.current += 1;
      const id = toastId.current;
      setToasts((current) => [...current.slice(-3), { id, message, tone }]);
      const timer = window.setTimeout(() => dismissToast(id), 4500);
      timers.current.push(timer);
    },
    [dismissToast],
  );

  const ownChannel = useMemo(
    () => state.profile
      ? accountChannels.find((channel) => channel.handle === state.profile?.handle) ?? toChannel(state.profile)
      : null,
    [state.profile, accountChannels],
  );

  const channels = useMemo(() => {
    const byId = new Map(CHANNELS.map((channel) => [channel.id, channel]));
    for (const channel of accountChannels) if (!byId.has(channel.id)) byId.set(channel.id, channel);
    if (ownChannel && !byId.has(ownChannel.id)) byId.set(ownChannel.id, ownChannel);
    return [...byId.values()];
  }, [ownChannel, accountChannels]);

  const videos = useMemo(
    () => [...state.drafts, ...VIDEOS],
    [state.drafts],
  );

  const getChannel = useCallback(
    (id: string) => id === 'me' ? ownChannel ?? undefined : channels.find((channel) => channel.id === id),
    [channels, ownChannel],
  );

  const getVideo = useCallback(
    (id: string) => videos.find((video) => video.id === id),
    [videos],
  );

  const commentsFor = useCallback(
    (videoId: string) =>
      [...SEED_COMMENTS, ...state.comments]
        .filter((comment) => comment.videoId === videoId)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [state.comments],
  );

  const isSubscribed = useCallback(
    (channelId: string) => state.subscriptions.includes(channelId),
    [state.subscriptions],
  );

  const updateSession = useCallback((profile: Profile | null) => {
    authChange.current += 1;
    setState((current) => current.profile?.id === profile?.id ? { ...current, profile } : readState(profile));
    setAuthPending(false);
    setAuthUnavailable(false);
    setAccountsNotConfigured(false);
  }, []);

  const signIn = useCallback(async (input: LoginInput) => {
    const { user } = await accountApi.login(input);
    updateSession(user);
  }, [updateSession]);

  const register = useCallback(async (input: RegisterInput) => {
    const { user } = await accountApi.register(input);
    updateSession(user);
  }, [updateSession]);

  const signOut = useCallback(async () => {
    await accountApi.logout();
    updateSession(null);
  }, [updateSession]);

  const toggleSubscribe = useCallback((channelId: string) => {
    setState((current) => {
      const subscribed = current.subscriptions.includes(channelId);
      return {
        ...current,
        subscriptions: subscribed
          ? current.subscriptions.filter((id) => id !== channelId)
          : [...current.subscriptions, channelId],
      };
    });
  }, []);

  const setVote = useCallback((videoId: string, vote: Vote) => {
    setState((current) => {
      const next = { ...current.votes };
      if (next[videoId] === vote) {
        delete next[videoId];
      } else {
        next[videoId] = vote;
      }
      return { ...current, votes: next };
    });
  }, []);

  const addComment = useCallback(
    (videoId: string, body: string) => {
      const trimmed = body.trim();
      if (!state.profile || !trimmed) return false;
      const comment: Comment = {
        id: `local-${Date.now()}`,
        videoId,
        author: state.profile.handle,
        body: trimmed.slice(0, 4000),
        createdAt: new Date().toISOString(),
        likes: 0,
        local: true,
      };
      setState((current) => ({ ...current, comments: [comment, ...current.comments] }));
      return true;
    },
    [state.profile],
  );

  const deleteComment = useCallback((commentId: string) => {
    setState((current) => ({
      ...current,
      comments: current.comments.filter((comment) => comment.id !== commentId),
    }));
  }, []);

  const toggleSpam = useCallback(
    (commentId: string) => {
      const seeded = SEED_COMMENTS.find((comment) => comment.id === commentId);
      if (seeded) {
        // Seeded rows are constants; their spam mark is session-local.
        toast('Sample comments cannot be permanently marked; your local ones can.', 'info');
        return;
      }
      setState((current) => ({
        ...current,
        comments: current.comments.map((comment) =>
          comment.id === commentId ? { ...comment, markedSpam: !comment.markedSpam } : comment,
        ),
      }));
    },
    [toast],
  );

  const createPlaylist = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const playlist: Playlist = {
        id: `pl-${Date.now()}`,
        name: trimmed.slice(0, 80),
        videoIds: [],
        createdAt: new Date().toISOString(),
      };
      setState((current) => ({ ...current, playlists: [...current.playlists, playlist] }));
      return playlist;
    },
    [],
  );

  const renamePlaylist = useCallback((playlistId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState((current) => ({
      ...current,
      playlists: current.playlists.map((playlist) =>
        playlist.id === playlistId ? { ...playlist, name: trimmed.slice(0, 80) } : playlist,
      ),
    }));
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setState((current) => ({
      ...current,
      playlists: current.playlists.filter((playlist) => playlist.id !== playlistId),
    }));
  }, []);

  const addToPlaylist = useCallback((playlistId: string, videoId: string) => {
    let added = false;
    setState((current) => ({
      ...current,
      playlists: current.playlists.map((playlist) => {
        if (playlist.id !== playlistId) return playlist;
        if (playlist.videoIds.includes(videoId)) return playlist;
        added = true;
        return { ...playlist, videoIds: [...playlist.videoIds, videoId] };
      }),
    }));
    return added;
  }, []);

  const removeFromPlaylist = useCallback((playlistId: string, videoId: string) => {
    setState((current) => ({
      ...current,
      playlists: current.playlists.map((playlist) =>
        playlist.id === playlistId
          ? { ...playlist, videoIds: playlist.videoIds.filter((id) => id !== videoId) }
          : playlist,
      ),
    }));
  }, []);

  const movePlaylistItem = useCallback(
    (playlistId: string, videoId: string, direction: -1 | 1) => {
      setState((current) => ({
        ...current,
        playlists: current.playlists.map((playlist) => {
          if (playlist.id !== playlistId) return playlist;
          const index = playlist.videoIds.indexOf(videoId);
          const target = index + direction;
          if (index < 0 || target < 0 || target >= playlist.videoIds.length) return playlist;
          const videoIds = [...playlist.videoIds];
          [videoIds[index], videoIds[target]] = [videoIds[target], videoIds[index]];
          return { ...playlist, videoIds };
        }),
      }));
    },
    [],
  );

  const videosInPlaylist = useCallback(
    (playlistId: string) => {
      const playlist = state.playlists.find((entry) => entry.id === playlistId);
      if (!playlist) return [];
      return playlist.videoIds
        .map((id) => videos.find((video) => video.id === id))
        .filter((video): video is Video => Boolean(video));
    },
    [state.playlists, videos],
  );

  const addDraft = useCallback((video: Video) => {
    setState((current) => ({ ...current, drafts: [video, ...current.drafts] }));
  }, []);

  // Plain object: the provider only renders when state or toasts change, so a
  // memo here would add a dependency list without preventing any re-render.
  const value: StoreValue = {
    ...state,
    authPending,
    authUnavailable,
    accountsNotConfigured,
    channelsUnavailable,
    videos,
    channels,
    ownChannel,
    getChannel,
    getVideo,
    commentsFor,
    isSubscribed,
    signIn,
    register,
    signOut,
    toggleSubscribe,
    setVote,
    addComment,
    deleteComment,
    toggleSpam,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addToPlaylist,
    removeFromPlaylist,
    movePlaylistItem,
    videosInPlaylist,
    addDraft,
    toasts,
    toast,
    dismissToast,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside <AppStoreProvider>');
  return store;
}
