import { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';

const SettingsContext = createContext();

const SETTING_KEY = 'default_landing_view';
const STORAGE_KEY = 'nitek_default_landing_view';
const WEB_MODE_KEY = 'web_operation_mode';
const WEB_MODE_STORAGE_KEY = 'nitek_web_operation_mode';
const MISSING_TABLE_KEY = 'nitek_sys_settings_missing';

export function SettingsProvider({ children }) {
  const [defaultLandingView, setDefaultLandingViewState] = useState(() => {
    return localStorage.getItem(STORAGE_KEY) || 'auto'; // 'auto' | 'event' | 'club'
  });
  const [webMode, setWebModeState] = useState(() => {
    const saved = localStorage.getItem(WEB_MODE_STORAGE_KEY);
    return saved === 'event' ? 'event' : 'basic'; // 'basic' | 'event'
  });
  const [loading, setLoading] = useState(true);

  const applySettingRow = (key, value) => {
    if (key === SETTING_KEY && value) {
      setDefaultLandingViewState(value);
      localStorage.setItem(STORAGE_KEY, value);
    } else if (key === WEB_MODE_KEY && (value === 'basic' || value === 'event')) {
      setWebModeState(value);
      localStorage.setItem(WEB_MODE_STORAGE_KEY, value);
    }
  };

  // Fetch settings from Supabase or fallback to localStorage
  const fetchSettings = async () => {
    if (!supabase || sessionStorage.getItem(MISSING_TABLE_KEY) === '1') {
      setLoading(false);
      return false;
    }

    try {
      const { data, error } = await supabase
        .from('system_settings')
        .select('key, value')
        .in('key', [SETTING_KEY, WEB_MODE_KEY]);

      if (error) {
        if (error.code === 'PGRST205' || error.code === '42P01' || String(error.message || '').includes('system_settings')) {
          sessionStorage.setItem(MISSING_TABLE_KEY, '1');
        }
        return false;
      }

      if (Array.isArray(data)) {
        for (const row of data) {
          applySettingRow(row.key, row.value);
        }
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
            if (payload.new && payload.new.key && payload.new.value) {
              applySettingRow(payload.new.key, payload.new.value);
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

  const persistSettingKey = async (key, value) => {
    if (!supabase || sessionStorage.getItem(MISSING_TABLE_KEY) === '1') return;
    try {
      await supabase.from('system_settings').upsert({
        key,
        value,
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Could not persist system setting to Supabase:', err);
    }
  };

  const setDefaultLandingView = async (newView) => {
    setDefaultLandingViewState(newView);
    localStorage.setItem(STORAGE_KEY, newView);
    await persistSettingKey(SETTING_KEY, newView);
  };

  const setWebMode = async (newMode) => {
    const normalized = newMode === 'event' ? 'event' : 'basic';
    setWebModeState(normalized);
    localStorage.setItem(WEB_MODE_STORAGE_KEY, normalized);
    await persistSettingKey(WEB_MODE_KEY, normalized);
  };

  return (
    <SettingsContext.Provider
      value={{
        defaultLandingView,
        setDefaultLandingView,
        webMode,
        setWebMode,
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
