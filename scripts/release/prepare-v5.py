#!/usr/bin/env python3
"""Build isolated Kingbase v5 npm tarballs. Never publishes or changes Git state."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile

SOURCE = Path(__file__).resolve().parents[2]
PACKAGES = {
    'engines-version': '@prisma-kb/engines-version',
    'engines': '@prisma-kb/engines',
    'prisma-schema-wasm': '@prisma-kb/prisma-schema-wasm',
    'client': '@prisma-kb/client',
    'cli': 'prisma-kb',
}
FIRST_PARTY = set(PACKAGES.values())


def read_json(file):
    return json.loads(file.read_text())


def write_json(file, value):
    file.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def run(command, cwd, env=None, log=None):
    if log:
        with log.open('w') as output:
            result = subprocess.run(command, cwd=cwd, env=env, stdout=output, stderr=subprocess.STDOUT)
        if result.returncode:
            print('\n'.join(log.read_text(errors='replace').splitlines()[-35:]), flush=True)
            raise RuntimeError(f'Command failed; see {log}')
    else:
        subprocess.run(command, cwd=cwd, env=env, check=True)


def link_dependencies(original, copied, workspace):
    """Keep registry dependencies installed locally; redirect workspace links to the copy."""
    if not original.is_dir():
        return
    copied.mkdir(parents=True, exist_ok=True)
    for entry in original.iterdir():
        if entry.name == '.pnpm':
            (copied / entry.name).symlink_to(entry.resolve(), target_is_directory=True)
        elif entry.name.startswith('@') and entry.is_dir() and not entry.is_symlink():
            link_dependencies(entry, copied / entry.name, workspace)
        else:
            resolved = entry.resolve()
            try:
                relative = resolved.relative_to(SOURCE)
            except ValueError:
                relative = None
            target = workspace / relative if relative and relative.parts[0] != 'node_modules' else resolved
            if relative and relative.parts[0] == 'packages' and 'node_modules' in relative.parts:
                target = resolved
            destination = copied / entry.name
            if not destination.exists() and not destination.is_symlink():
                destination.symlink_to(target, target_is_directory=entry.is_dir())


def prepare_workspace(output, version, revision):
    workspace = output / 'build-source'
    workspace.mkdir()
    tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=SOURCE).decode().split('\0')
    for name in tracked:
        source = SOURCE / name
        if not name or not source.is_file():
            continue
        target = workspace / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    for package in (SOURCE / 'packages').iterdir():
        if not (package / 'package.json').is_file():
            continue
        copied = workspace / 'packages' / package.name
        copied.mkdir(parents=True, exist_ok=True)
        for artifact in ['dist', 'declaration', 'runtime', 'generator-build', 'build', 'prisma-client']:
            directory = package / artifact
            if directory.is_dir():
                shutil.copytree(directory, copied / artifact, dirs_exist_ok=True)
        link_dependencies(package / 'node_modules', copied / 'node_modules', workspace)
        file = copied / 'package.json'
        data = read_json(file)
        data['version'] = version
        if package.name == 'engines-version':
            data['prisma']['enginesVersion'] = revision
        if package.name == 'cli':
            data['prisma']['prismaCommit'] = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=SOURCE).decode().strip()
        write_json(file, data)
    link_dependencies(SOURCE / 'node_modules', workspace / 'node_modules', workspace)
    return workspace


def package_manifest(folder, name, version):
    data = read_json(folder / 'package.json')
    data['name'] = name
    data['version'] = version
    data['repository'] = {'type': 'git', 'url': 'git+https://github.com/lifeng5210/prisma-v5.git'}
    data.pop('devDependencies', None)
    data.pop('enginesOverride', None)
    data.pop('resolutions', None)
    for group in ['dependencies', 'optionalDependencies', 'peerDependencies']:
        if group not in data:
            continue
        mapped = {}
        for dependency, value in data[group].items():
            if dependency in FIRST_PARTY:
                mapped[dependency] = version
            elif value.startswith('workspace:'):
                mapped[dependency] = '5.22.0'
            elif value.startswith(('file:', 'link:')):
                raise RuntimeError(f'Local dependency in release: {dependency}={value}')
            else:
                mapped[dependency] = value
        data[group] = mapped
    if name == '@prisma-kb/client':
        data['peerDependencies'] = {'prisma-kb': version}
        data['peerDependenciesMeta'] = {'prisma-kb': {'optional': True}}
    data['publishConfig'] = {'access': 'public', 'tag': 'legacy5', 'registry': 'https://registry.npmjs.org/'}
    allowed_scripts = {'postinstall', 'preinstall'}
    data['scripts'] = {key: value for key, value in data.get('scripts', {}).items() if key in allowed_scripts}
    write_json(folder / 'package.json', data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--version', default='5.22.0-kb.1')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--skip-build', action='store_true', help='Pack an already completed isolated build')
    parser.add_argument('--resume', action='store_true', help='Resume a previously prepared isolated build')
    args = parser.parse_args()
    if not re.fullmatch(r'5\.22\.0-kb\.[1-9][0-9]*', args.version):
        parser.error('Expected a Kingbase Prisma 5.22.0 version such as 5.22.0-kb.1')
    output = args.output.resolve()
    if output.exists() and not args.resume:
        parser.error('Output directory already exists; use a fresh directory to preserve earlier results')
    output.mkdir(parents=True, exist_ok=True)
    (output / 'logs').mkdir(exist_ok=True)
    (output / 'packages').mkdir(exist_ok=True)
    (output / 'tarballs').mkdir(exist_ok=True)
    revision = read_json(SOURCE / 'packages/engines-version/package.json')['prisma']['enginesVersion']
    if args.skip_build and not args.resume:
        parser.error('--skip-build requires --resume')
    workspace = output / 'build-source' if args.resume else prepare_workspace(output, args.version, revision)
    if read_json(workspace / 'packages/engines-version/package.json')['prisma']['enginesVersion'] != revision:
        raise RuntimeError('Isolated build uses a different engine revision; use a fresh output directory')
    env = {**os.environ, 'CI': '1', 'CHECKPOINT_DISABLE': '1', 'PRISMA_HIDE_UPDATE_MESSAGE': '1', 'npm_config_cache': str(output / 'npm-cache')}
    env.pop('DEV', None)
    env.pop('WATCH', None)
    for package in ([] if args.skip_build else ['schema-files-loader', 'fetch-engine', 'engines', 'generator-helper', 'internals', 'migrate', 'client', 'cli']):
        print(f'Building {package}...', flush=True)
        run(['node', '--import', str(SOURCE / 'node_modules/tsx/dist/loader.mjs'), 'helpers/build.ts'], workspace / 'packages' / package,
            env, output / 'logs' / f'build-{package}.log')
    wasm = SOURCE.parent / 'prisma-engines-v5/target/prisma-schema-wasm'
    if not (wasm / 'src/prisma_schema_build_bg.wasm').is_file():
        raise RuntimeError('Build KES v5 prisma-schema-wasm before preparing npm packages')
    tarballs = []
    for folder, name in PACKAGES.items():
        source = wasm if folder == 'prisma-schema-wasm' else workspace / 'packages' / folder
        staged = output / 'packages' / folder
        pack = subprocess.run(['npm', 'pack', '--ignore-scripts', '--json', '--pack-destination', str(output / 'tarballs')],
                              cwd=source, env=env, capture_output=True, text=True, check=True)
        entry = json.loads(pack.stdout)[0]
        archive = output / 'tarballs' / entry['filename']
        with tarfile.open(archive) as tar:
            for item in tar.getmembers():
                relative = Path(item.name)
                if relative.parts[0] != 'package' or '..' in relative.parts or item.issym() or item.islnk():
                    raise RuntimeError(f'Unsafe npm pack entry: {item.name}')
            tar.extractall(output / 'unpack')
        if staged.exists():
            shutil.rmtree(staged)
        shutil.move(str(output / 'unpack/package'), staged)
        archive.unlink()
        package_manifest(staged, name, args.version)
        # CLI contains a copy of Client for Studio; keep that embedded manifest aligned as well.
        if (staged / 'prisma-client/package.json').is_file():
            package_manifest(staged / 'prisma-client', '@prisma-kb/client', args.version)
        pack = subprocess.run(['npm', 'pack', '--ignore-scripts', '--json', '--pack-destination', str(output / 'tarballs')],
                              cwd=staged, env=env, capture_output=True, text=True, check=True)
        result = json.loads(pack.stdout)[0]
        packed_manifest = read_json(staged / 'package.json')
        for dependency, requirement in packed_manifest.get('dependencies', {}).items():
            if dependency.startswith('@prisma-kb/') and requirement != args.version:
                raise RuntimeError(f'Mismatched release dependency: {dependency}={requirement}')
        archive = output / 'tarballs' / result['filename']
        tarballs.append({'name': name, 'version': args.version, 'file': str(archive),
                         'size': archive.stat().st_size, 'sha256': hashlib.sha256(archive.read_bytes()).hexdigest()})
        print(f'Packed {name}@{args.version}', flush=True)
    write_json(output / 'release.json', {'version': args.version, 'engineRevision': revision, 'distTag': 'legacy5',
                                        'published': False, 'packages': tarballs})
    print(f'Release artifacts: {output}', flush=True)


if __name__ == '__main__':
    main()
