import { createContext, useContext } from 'react'
import { QuantityCategory } from '../../src/shared/units'
import { SymbolResource } from './api'

/** Server data the editor components read: symbols and unit preferences. */
export interface ServerData {
  symbols: SymbolResource[]
  categories: QuantityCategory[]
  activeUnits: unknown
}

export const ServerDataContext = createContext<ServerData>({
  symbols: [],
  categories: [],
  activeUnits: undefined
})

export const useServerData = () => useContext(ServerDataContext)
