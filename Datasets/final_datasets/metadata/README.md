# Bangalore Transit Planning Dataset

## Overview

This dataset package supports a transit planning application for Bangalore. It integrates infrastructure, demand, and traffic data to enable route planning and urban mobility analysis.

## Components

### Spatial Layers

* Road Network: classified roads with speed and capacity
* Entities: POIs mapped to wards
* Population Grid: density-based demand layer
* Land Use: derived classification per ward
* Transit: metro lines, stations, bus routes and stops

### Tabular Layers

* Traffic Metrics: peak vs off-peak comparisons
* Construction Costs: baseline estimates for transit systems

## Key Assumptions

* Traffic data is aggregated and modeled
* Land use is heuristic-based, not official
* Cost values are estimates from public reports

## Limitations

* No real-time traffic
* Approximate population distribution
* Some spatial joins use nearest mapping

## Use Cases

* Transit planning
* Congestion analysis
* Infrastructure feasibility
* Urban data visualization
