import { createContext, useContext } from 'react'
import { QuantityCategory } from '../../src/shared/units'
import { SymbolResource } from './api'

/** Server data the editor components read: symbols and unit preferences. */
export interface ServerData {
  symbols: SymbolResource[]
  categories: QuantityCategory[]
  activeUnits: unknown
  /** GET /signalk/v1/unitpreferences/definitions: the units each base unit converts to. */
  unitDefinitions: unknown
  /** GET /signalk/v1/unitpreferences/custom-definitions. */
  customUnitDefinitions: unknown
}

export const ServerDataContext = createContext<ServerData>({
  symbols: [],
  categories: [],
  activeUnits: undefined,
  unitDefinitions: undefined,
  customUnitDefinitions: undefined
})

export const useServerData = () => useContext(ServerDataContext)
