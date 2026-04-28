import csv
import xml.etree.ElementTree as ET
from xml.dom import minidom

csv_file = '/Users/shivarajchougala/hackathon/HF26-08/web/public/metro_stations.csv'
xml_file = '/Users/shivarajchougala/hackathon/HF26-08/go_train_stations_xslttransf/BMRCL_Stations.xml'

root = ET.Element("BMRCL_Stations")

with open(csv_file, mode='r', encoding='utf-8') as f:
    reader = csv.DictReader(f)
    for row in reader:
        station = ET.SubElement(root, "Station")
        
        fid = ET.SubElement(station, "FID")
        fid.text = row['station_id']
        
        name = ET.SubElement(station, "STA_NAM")
        name.text = row['Name']
        
        x = ET.SubElement(station, "POINT_X")
        x.text = row['lon']
        
        y = ET.SubElement(station, "POINT_Y")
        y.text = row['lat']
        
        code = ET.SubElement(station, "BMRCLCODE")
        code.text = "100" # Generic code for metro station

# Pretty print
xml_str = minidom.parseString(ET.tostring(root)).toprettyxml(indent="  ")

with open(xml_file, "w", encoding='utf-8') as f:
    f.write(xml_str)

print(f"Successfully converted {csv_file} to {xml_file}")
