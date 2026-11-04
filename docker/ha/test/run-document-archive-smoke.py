#!/usr/bin/env python3
"""Create a fresh private Unixsocket-only PostgreSQL for synthetic archive tests."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

parser=argparse.ArgumentParser()
parser.add_argument('--pg-bin',required=True)
args=parser.parse_args()
root=Path(__file__).resolve().parents[3]
directory=Path(tempfile.mkdtemp(prefix='qcas-document-archive-',dir='/private/tmp'))
socket=directory/'socket';socket.mkdir()
data=directory/'pgdata'
started=False
try:
    subprocess.run([str(Path(args.pg_bin)/'initdb'),'-D',str(data),'-U','postgres','--auth=trust','--no-locale','--encoding=UTF8','--no-sync'],check=True,stdout=subprocess.DEVNULL)
    subprocess.run([str(Path(args.pg_bin)/'pg_ctl'),'-D',str(data),'-l',str(directory/'postgres.log'),'-o',f"-k {socket} -p 55488 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=15 -c max_wal_size=64MB",'-w','start'],check=True,stdout=subprocess.DEVNULL)
    started=True
    subprocess.run(['node',str(root/'apps/backend/test/document-archive-outbox.native.mjs')],check=True,env={**os.environ,'ARCHIVE_TEST_SOCKET':str(socket),'ARCHIVE_TEST_PORT':'55488'},cwd=root)
finally:
    if started:
        subprocess.run([str(Path(args.pg_bin)/'pg_ctl'),'-D',str(data),'-m','immediate','-w','stop'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    shutil.rmtree(directory)
