import osmnx as ox

place_name = "Bangalore, India"

G = ox.graph_from_place(place_name, network_type="drive")

ox.save_graph_geopackage(G, filepath="bangalore_roads.gpkg")

print("Saved successfully")
