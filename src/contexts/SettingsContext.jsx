import { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';

const SettingsContext = createContext();

const SETTING_KEY = 'default_landing_view';
const STORAGE_KEY = 'nitek_default_landing_view';
const MISSING_TABLE_KEY = 'nitek_sys_settings_missing';

export function SettingsProvider({ children }) {
  const [defaultLandingView, setDefaultLandingViewState] = useState(() => {
    return localStorage.getItem(STORAGE_KEY) || 'auto'; // 'auto' | 'event' | 'club'
  });
  const [loading, setLoading] = useState(true);

  // Fetch setting from Supabase or fallback to localStorage
  const fetchSettings = async () => {
    if (!supabase || sessionStorage.getItem(MISSING_TABLE_KEY) === '1') {
      setLoading(false);
      return false;
    }

    try {
      const { data, error } = await supabase
        .from('system_settings')
        .select('*')
        .eq('key', SETTING_KEY)
        .maybeSingle();

      if (error) {
        if (error.code === 'PGRST205' || error.code === '42P01' || String(error.message || '').includes('system_settings')) {
          sessionStorage.setItem(MISSING_TABLE_KEY, '1');
        }
        return false;
      }

      if (data && data.value) {
        setDefaultLandingViewState(data.value);
        localStorage.setItem(STORAGE_KEY, data.value);
      }
      return true;
    } catch (_err) {
      // Table may not exist yet, gracefully use localStorage
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let channel = null;
    let active = true;

    fetchSettings().then((tableReady) => {
      if (!active || !tableReady || !supabase) return;
      channel = supabase
        .channel('system-settings-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'system_settings' },
          (payload) => {
            if (payload.new && payload.new.key === SETTING_KEY && payload.new.value) {
              setDefaultLandingViewState(payload.new.value);
              localStorage.setItem(STORAGE_KEY, payload.new.value);
            }
          }
        )
        .subscribe();
    });

    return () => {
      active = false;
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, []);

  const setDefaultLandingView = async (newView) => {
    setDefaultLandingViewState(newView);
    localStorage.setItem(STORAGE_KEY, newView);

    if (supabase) {
      try {
        await supabase
          .from('system_settings')
          .upsert({
            key: SETTING_KEY,
            value: newView,
            updated_at: new Date().toISOString(),
          });
      } catch (err) {
        console.warn('Could not persist system setting to Supabase:', err);
      }
    }
  };

  return (
    <SettingsContext.Provider
      value={{
        defaultLandingView,
        setDefaultLandingView,
        loading,
        fetchSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}
