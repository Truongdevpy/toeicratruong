import React, { createContext, useContext, useState, useCallback } from 'react';

export interface FloatingScrollAction {
  title: string;
  onClick: () => void;
}

type SetScrollAction = (action: FloatingScrollAction | null) => void;

type SetBottomOffset = (offset: boolean) => void;

const FloatingDockStateContext = createContext<FloatingScrollAction | null | undefined>(undefined);
const FloatingDockSetterContext = createContext<SetScrollAction | null>(null);
const FloatingDockOffsetContext = createContext<boolean>(false);
const FloatingDockOffsetSetterContext = createContext<SetBottomOffset | null>(null);

export const FloatingDockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [scrollAction, setScrollActionState] = useState<FloatingScrollAction | null>(null);
  const [bottomOffset, setBottomOffsetState] = useState<boolean>(false);

  const setScrollAction = useCallback((action: FloatingScrollAction | null) => {
    setScrollActionState(action);
  }, []);

  const setBottomOffset = useCallback((offset: boolean) => {
    setBottomOffsetState(offset);
  }, []);

  return (
    <FloatingDockSetterContext.Provider value={setScrollAction}>
      <FloatingDockOffsetSetterContext.Provider value={setBottomOffset}>
        <FloatingDockStateContext.Provider value={scrollAction}>
          <FloatingDockOffsetContext.Provider value={bottomOffset}>
            {children}
          </FloatingDockOffsetContext.Provider>
        </FloatingDockStateContext.Provider>
      </FloatingDockOffsetSetterContext.Provider>
    </FloatingDockSetterContext.Provider>
  );
};

export const useOptionalFloatingDock = () => {
  const scrollAction = useContext(FloatingDockStateContext);
  const setScrollAction = useContext(FloatingDockSetterContext);
  const bottomOffset = useContext(FloatingDockOffsetContext);
  const setBottomOffset = useContext(FloatingDockOffsetSetterContext);
  if (setScrollAction === null) return null;
  return {
    scrollAction: scrollAction ?? null,
    setScrollAction,
    bottomOffset,
    setBottomOffset: setBottomOffset ?? (() => {}),
  };
};

export const useOptionalFloatingDockSetter = () => useContext(FloatingDockSetterContext);
