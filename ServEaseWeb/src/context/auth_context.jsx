import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { me } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [provider, setProvider] = useState(null);
  const [loading, setLoading] = useState(true);

  // Keep the provider application alongside the account. Its verification status is
  // independent of whether the user is currently viewing the customer or provider screens.
  const refreshUser = useCallback(async () => {
    const data = await me();
    setUser(data.user);
    setProvider(data.provider || null);
    return data;
  }, []);

  // On refresh, if a token is already saved, restore the session from it.
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }
    refreshUser()
      .catch(() => {
        localStorage.removeItem('token');
        setProvider(null);
      })
      .finally(() => setLoading(false));
  }, [refreshUser]);

  return (
    <AuthContext.Provider value={{ user, setUser, provider, setProvider, loading, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);