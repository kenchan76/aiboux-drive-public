# Independent Swift syntax and OpenStep Xcode project parsing, not an iOS build.
from pathlib import Path
from tree_sitter import Language, Parser
import tree_sitter_swift
from openstep_parser import OpenStepDecoder

project=Path(__file__).resolve().parents[1]/'iOS'
source=project/'AibouxDrive.xcodeproj/project.pbxproj'
with source.open() as f: pbx=OpenStepDecoder.ParseFromFile(f)
objects=pbx['objects']
assert objects[pbx['rootObject']]['isa']=='PBXProject'
target=next(obj for obj in objects.values() if obj.get('isa')=='PBXNativeTarget')
assert target['productType']=='com.apple.product-type.application'
assert len(target['buildPhases'])==3
parser=Parser(Language(tree_sitter_swift.language()))
for filename in ('AibouxDriveApp.swift','DriveModel.swift'):
 raw=(project/filename).read_bytes()
 tree=parser.parse(raw)
 if tree.root_node.has_error:
    stack=[tree.root_node]
    while stack:
      n=stack.pop()
      if n.is_error or n.is_missing:
        print(filename,n.start_point,n.type,raw[n.start_byte:n.end_byte][:130].decode('utf-8',errors='replace'))
      if n.has_error: stack.extend(reversed(n.children))
    raise SystemExit(1)
 print(filename,'Swift syntax OK')
print('OpenStep project parse OK')
