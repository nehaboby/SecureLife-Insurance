import { createContext, useContext, useMemo, useState } from 'react';
import { auth, currentUser } from '../data/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => currentUser());

  const value = useMemo(() => ({
    user,
    isAdmin: user?.role === 'ADMIN',
    async login(email, password) {
      const u = await auth.login(email, password);
      setUser(u);
      return u;
    },
    async register(form) {
      const u = await auth.register(form);
      setUser(u);
      return u;
    },
    logout() {
      auth.logout();
      setUser(null);
    },
    refresh() {
      setUser(currentUser());
    },
  }), [user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
